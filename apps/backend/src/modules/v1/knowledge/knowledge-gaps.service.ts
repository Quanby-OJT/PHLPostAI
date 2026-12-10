import { Injectable, Logger } from "@nestjs/common"
import { Cron, CronExpression } from "@nestjs/schedule"
import { ORPCError } from "@orpc/server"

import type {
	KnowledgeGap,
	KnowledgeGapDraftResponse,
	KnowledgeGapRebuildResponse,
	KnowledgeLanguage,
} from "@repo/contracts"

import { AuditService } from "@/common/audit/audit.service"
import { env } from "@/config/env.config"
import { RagGatewayService } from "@/modules/v1/corpus/rag-gateway.service"

import {
	clusterQuestions,
	closestMatch,
	cosine,
	KNOWN_GROUP_THRESHOLD,
	MAX_EXAMPLES,
	meanVector,
} from "./knowledge-gaps.clustering"
import {
	KnowledgeGapsRepository,
	type GapRow,
	type GapUpdate,
	type NewOpenGap,
} from "./knowledge-gaps.repository"
import { KnowledgeService, type KnowledgeActor } from "./knowledge.service"

/** Unanswered questions from this many days are grouped. */
export const GAP_WINDOW_DAYS = 30
export const MAX_GROUPED_QUESTIONS = 500
const MAX_RESOLUTION_QUESTIONS = 200
const EMBED_BATCH_SIZE = 200
const MAX_EMBED_TEXT_LENGTH = 2000
const ARTICLE_LANGUAGES: ReadonlySet<string> = new Set<KnowledgeLanguage>([
	"en",
	"fil",
	"ceb",
	"ilo",
])

/** The scheduled run has no user; the RAG token names the job instead. */
const JOB_PRINCIPAL = { principal: "knowledge-gaps-job", permissions: ["knowledge.gaps.view"] }

interface GroupWithCentroid {
	row: GapRow
	centroid: number[]
}

function toGap(row: GapRow): KnowledgeGap {
	return {
		id: row.id,
		label: row.label,
		category: row.category,
		language: row.language,
		questionCount: row.questionCount,
		examplesMasked: row.examplesMasked,
		status: row.status,
		draftArticleId: row.draftArticleId,
		updatedAt: row.updatedAt,
	}
}

function parseEmbeddings(value: unknown, expected: number): number[][] {
	const embeddings = (value as { embeddings?: unknown } | null)?.embeddings
	if (
		!Array.isArray(embeddings) ||
		embeddings.length !== expected ||
		!embeddings.every(
			vector => Array.isArray(vector) && vector.every(item => typeof item === "number")
		)
	) {
		throw new Error("The embedding service returned an unexpected response")
	}
	return embeddings as number[][]
}

export function draftBody(examples: readonly string[]): string {
	return [
		"Customers asked questions like these, and the assistant had no approved article to answer them:",
		"",
		...examples.map(example => `- ${example}`),
		"",
		"Replace this text with the approved answer, then submit the draft for review.",
	].join("\n")
}

/**
 * Knowledge gaps (KB-3): groups the questions the assistant could not answer so staff
 * know which articles to write. Reads `messages`; writes only `knowledge_gaps`.
 */
@Injectable()
export class KnowledgeGapsService {
	private readonly logger = new Logger(KnowledgeGapsService.name)
	private running: Promise<KnowledgeGapRebuildResponse> | null = null

	constructor(
		private readonly repository: KnowledgeGapsRepository,
		private readonly knowledge: KnowledgeService,
		private readonly ragGateway: RagGatewayService,
		private readonly audit: AuditService
	) {}

	async list(): Promise<KnowledgeGap[]> {
		return (await this.repository.list()).map(toGap)
	}

	@Cron(CronExpression.EVERY_HOUR, { name: "knowledge-gaps-rebuild" })
	async scheduledRebuild(): Promise<void> {
		if (env.NODE_ENV === "test") return
		try {
			await this.rebuild()
		} catch (error) {
			this.logger.warn(
				`Knowledge gap rebuild failed: ${error instanceof Error ? error.message : "unknown error"}`
			)
		}
	}

	/** A run already in progress is shared rather than started twice in this process. */
	async rebuild(actor?: KnowledgeActor): Promise<KnowledgeGapRebuildResponse> {
		this.running ??= this.runRebuild(actor).finally(() => {
			this.running = null
		})
		return this.running
	}

	async draft(id: string, actor: KnowledgeActor): Promise<KnowledgeGapDraftResponse> {
		const existing = await this.repository.find(id)
		if (!existing) {
			throw new ORPCError("NOT_FOUND", {
				message: "This group no longer exists. Refresh the list.",
			})
		}
		const claimed = await this.repository.claimForDraft(id)
		if (!claimed) {
			throw new ORPCError("CONFLICT", {
				message: "A draft has already been started for this group.",
			})
		}
		let articleId: string
		try {
			const language = (
				ARTICLE_LANGUAGES.has(claimed.language) ? claimed.language : "en"
			) as KnowledgeLanguage
			const article = await this.knowledge.create(
				{
					title: claimed.label.slice(0, 200),
					category: claimed.category,
					languages: [language],
					language,
					body: draftBody(claimed.examplesMasked),
				},
				actor
			)
			articleId = article.id
		} catch (error) {
			await this.repository.releaseDraftClaim(id)
			throw error
		}
		const linked = await this.repository.linkDraft(id, articleId)
		await this.audit.writeAudit({
			actorId: actor.userId,
			actorType: "user",
			action: "knowledge.gap.draft_created",
			resourceType: "knowledge_gap",
			resourceId: id,
			before: { status: "open" },
			after: { status: "in_progress", draftArticleId: articleId },
		})
		return { gap: toGap(linked ?? { ...claimed, draftArticleId: articleId }), articleId }
	}

	private async runRebuild(actor?: KnowledgeActor): Promise<KnowledgeGapRebuildResponse> {
		const since = new Date(Date.now() - GAP_WINDOW_DAYS * 24 * 3600 * 1000)
		const [questions, kept] = await Promise.all([
			this.repository.unansweredQuestions(since, MAX_GROUPED_QUESTIONS),
			this.repository.listByStatus(["in_progress", "resolved"]),
		])
		const drafting = kept.filter(row => row.status === "in_progress" && row.draftArticleId)
		const approvals = await this.repository.firstApprovals(
			drafting.map(row => row.draftArticleId as string)
		)
		const earliestApproval = [...approvals.values()].sort((a, b) => a.getTime() - b.getTime())[0]
		const answered = earliestApproval
			? await this.repository.confidentQuestions(earliestApproval, MAX_RESOLUTION_QUESTIONS)
			: []

		const vectors = await this.embed(
			[
				...questions.map(question => question.text),
				...kept.flatMap(row => row.examplesMasked),
				...answered.map(question => question.text),
			],
			actor
		)
		const vectorOf = (text: string) => vectors.get(text) ?? []

		const known: GroupWithCentroid[] = kept
			.filter(row => row.examplesMasked.length > 0)
			.map(row => ({ row, centroid: meanVector(row.examplesMasked.map(vectorOf)) }))

		const clusters = clusterQuestions(
			questions.map(question => ({ ...question, vector: vectorOf(question.text) }))
		)

		const open: NewOpenGap[] = []
		const updates = new Map<string, GapUpdate>()
		for (const cluster of clusters) {
			const match = closestMatch(
				cluster.centroid,
				known.filter(
					group =>
						group.row.category === cluster.category && group.row.language === cluster.language
				),
				KNOWN_GROUP_THRESHOLD
			)
			if (!match) {
				open.push({
					label: cluster.label,
					category: cluster.category,
					language: cluster.language,
					questionCount: cluster.questionCount,
					examplesMasked: cluster.examples,
				})
				continue
			}
			// A resolved group keeps its state; its older questions stay with it.
			if (match.row.status !== "in_progress") continue
			const previous = updates.get(match.row.id)
			updates.set(match.row.id, {
				id: match.row.id,
				questionCount: (previous?.questionCount ?? 0) + cluster.questionCount,
				examplesMasked: [
					...new Set([...(previous?.examplesMasked ?? []), ...cluster.examples]),
				].slice(0, MAX_EXAMPLES),
			})
		}

		// AC3: an approved draft resolves its group once a similar question is answered confidently.
		const resolvedIds = known
			.filter(group => {
				const approvedAt = group.row.draftArticleId
					? approvals.get(group.row.draftArticleId)
					: undefined
				if (group.row.status !== "in_progress" || !approvedAt) return false
				return answered.some(
					question =>
						question.askedAt > approvedAt &&
						cosine(group.centroid, vectorOf(question.text)) >= KNOWN_GROUP_THRESHOLD
				)
			})
			.map(group => group.row.id)

		const applied = await this.repository.applyRebuild({
			open,
			updates: [...updates.values()].filter(update => !resolvedIds.includes(update.id)),
			resolvedIds,
		})
		const result = {
			groups: open.length,
			questions: questions.length,
			resolved: resolvedIds.length,
		}
		if (!applied) {
			this.logger.log("Another knowledge gap rebuild is running; skipped this one")
			return { groups: 0, questions: 0, resolved: 0 }
		}
		if (actor) {
			await this.audit.writeAudit({
				actorId: actor.userId,
				actorType: "user",
				action: "knowledge.gaps.rebuilt",
				resourceType: "knowledge_gaps",
				resourceId: null,
				after: result,
			})
		}
		return result
	}

	private async embed(texts: readonly string[], actor?: KnowledgeActor) {
		const unique = [...new Set(texts)]
		const vectors = new Map<string, number[]>()
		for (let start = 0; start < unique.length; start += EMBED_BATCH_SIZE) {
			const batch = unique.slice(start, start + EMBED_BATCH_SIZE)
			const response = await this.ragGateway.embedGapQuestions({
				texts: batch.map(text => text.slice(0, MAX_EMBED_TEXT_LENGTH)),
				principal: actor?.userId ?? JOB_PRINCIPAL.principal,
				permissions: actor?.permissions ?? JOB_PRINCIPAL.permissions,
				correlationId: actor?.requestId ?? crypto.randomUUID(),
			})
			parseEmbeddings(response, batch.length).forEach((vector, index) => {
				vectors.set(batch[index]!, vector)
			})
		}
		return vectors
	}
}
