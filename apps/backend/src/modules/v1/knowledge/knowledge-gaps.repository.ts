import { Injectable } from "@nestjs/common"
import { and, desc, eq, gt, gte, inArray, isNotNull, isNull, min, sql, type SQL } from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"

import { knowledgeArticleVersions, knowledgeGaps, messages } from "@repo/db/schema"

import { db } from "@/common/database/database.client"

export type GapRow = typeof knowledgeGaps.$inferSelect
export type GapStatus = GapRow["status"]

export interface StoredQuestion {
	text: string
	category: string
	language: string
	askedAt: Date
}

export interface NewOpenGap {
	label: string
	category: string
	language: string
	questionCount: number
	examplesMasked: string[]
}

export interface GapUpdate {
	id: string
	questionCount: number
	examplesMasked: string[]
}

/** Answer kinds that mean the assistant could not answer from its articles (KB-3 AC1). */
const UNANSWERED_KINDS = ["uncertain", "refusal"] as const

/**
 * KB-3 data access. Reads `messages` (the customer question is the row just before the
 * assistant's reply in the same conversation, already masked); writes only `knowledge_gaps`.
 */
@Injectable()
export class KnowledgeGapsRepository {
	private readonly reply = messages
	private readonly question = alias(messages, "question")

	list(): Promise<GapRow[]> {
		return db
			.select()
			.from(knowledgeGaps)
			.orderBy(
				sql`case ${knowledgeGaps.status} when 'open' then 0 when 'in_progress' then 1 else 2 end`,
				desc(knowledgeGaps.questionCount),
				desc(knowledgeGaps.updatedAt)
			)
	}

	async find(id: string): Promise<GapRow | null> {
		const [row] = await db.select().from(knowledgeGaps).where(eq(knowledgeGaps.id, id)).limit(1)
		return row ?? null
	}

	listByStatus(statuses: readonly GapStatus[]): Promise<GapRow[]> {
		return db
			.select()
			.from(knowledgeGaps)
			.where(inArray(knowledgeGaps.status, [...statuses]))
	}

	/** Customer questions the assistant answered as uncertain or refused, newest first. */
	unansweredQuestions(since: Date, limit: number): Promise<StoredQuestion[]> {
		return this.questions(
			inArray(this.reply.answerKind, [...UNANSWERED_KINDS]),
			gte(this.reply.createdAt, since),
			limit
		)
	}

	/** Customer questions answered confidently after the given time (AC3). */
	confidentQuestions(since: Date, limit: number): Promise<StoredQuestion[]> {
		return this.questions(
			eq(this.reply.answerKind, "answer"),
			gt(this.reply.createdAt, since),
			limit
		)
	}

	/** When each article first had a version approved. */
	async firstApprovals(articleIds: readonly string[]): Promise<Map<string, Date>> {
		if (articleIds.length === 0) return new Map()
		const rows = await db
			.select({
				articleId: knowledgeArticleVersions.articleId,
				approvedAt: min(knowledgeArticleVersions.approvedAt),
			})
			.from(knowledgeArticleVersions)
			.where(
				and(
					inArray(knowledgeArticleVersions.articleId, [...articleIds]),
					isNotNull(knowledgeArticleVersions.approvedAt)
				)
			)
			.groupBy(knowledgeArticleVersions.articleId)
		return new Map(
			rows.flatMap(row => (row.approvedAt ? [[row.articleId, row.approvedAt] as const] : []))
		)
	}

	/** Marks an open group in progress; null when it is no longer open. */
	async claimForDraft(id: string): Promise<GapRow | null> {
		const [row] = await db
			.update(knowledgeGaps)
			.set({ status: "in_progress", updatedAt: new Date() })
			.where(and(eq(knowledgeGaps.id, id), eq(knowledgeGaps.status, "open")))
			.returning()
		return row ?? null
	}

	async releaseDraftClaim(id: string): Promise<void> {
		await db
			.update(knowledgeGaps)
			.set({ status: "open", updatedAt: new Date() })
			.where(
				and(
					eq(knowledgeGaps.id, id),
					eq(knowledgeGaps.status, "in_progress"),
					isNull(knowledgeGaps.draftArticleId)
				)
			)
	}

	async linkDraft(id: string, articleId: string): Promise<GapRow | null> {
		const [row] = await db
			.update(knowledgeGaps)
			.set({ draftArticleId: articleId, updatedAt: new Date() })
			.where(eq(knowledgeGaps.id, id))
			.returning()
		return row ?? null
	}

	/**
	 * Replaces the open groups and updates the others in one transaction. Returns false
	 * when another rebuild holds the lock, so two runs never interleave.
	 */
	async applyRebuild(input: {
		open: readonly NewOpenGap[]
		updates: readonly GapUpdate[]
		resolvedIds: readonly string[]
	}): Promise<boolean> {
		return db.transaction(async tx => {
			const lock = await tx.execute<{ locked: boolean }>(
				sql`select pg_try_advisory_xact_lock(hashtext('knowledge_gaps_rebuild')) as locked`
			)
			if (!lock.rows[0]?.locked) return false
			const now = new Date()
			await tx.delete(knowledgeGaps).where(eq(knowledgeGaps.status, "open"))
			if (input.open.length > 0) {
				await tx
					.insert(knowledgeGaps)
					.values(input.open.map(gap => ({ ...gap, status: "open" as const })))
			}
			for (const update of input.updates) {
				await tx
					.update(knowledgeGaps)
					.set({
						questionCount: update.questionCount,
						examplesMasked: update.examplesMasked,
						updatedAt: now,
					})
					.where(and(eq(knowledgeGaps.id, update.id), eq(knowledgeGaps.status, "in_progress")))
			}
			if (input.resolvedIds.length > 0) {
				await tx
					.update(knowledgeGaps)
					.set({ status: "resolved", updatedAt: now })
					.where(
						and(
							inArray(knowledgeGaps.id, [...input.resolvedIds]),
							eq(knowledgeGaps.status, "in_progress")
						)
					)
			}
			return true
		})
	}

	private async questions(kind: SQL, period: SQL, limit: number): Promise<StoredQuestion[]> {
		const rows = await db
			.select({
				text: this.question.content,
				category: this.question.inquiryCategory,
				language: this.question.language,
				askedAt: this.reply.createdAt,
			})
			.from(this.reply)
			.innerJoin(
				this.question,
				and(
					eq(this.question.conversationId, this.reply.conversationId),
					eq(this.question.turnIndex, sql`${this.reply.turnIndex} - 1`),
					eq(this.question.sender, "customer")
				)
			)
			.where(
				and(
					eq(this.reply.sender, "assistant"),
					kind,
					period,
					sql`length(trim(${this.question.content})) > 0`
				)
			)
			.orderBy(desc(this.reply.createdAt))
			.limit(limit)
		return rows.map(row => ({
			text: row.text,
			category: row.category ?? "other",
			language: row.language ?? "en",
			askedAt: row.askedAt,
		}))
	}
}
