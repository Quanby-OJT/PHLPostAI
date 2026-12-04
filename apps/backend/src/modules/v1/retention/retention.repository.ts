import { Injectable } from "@nestjs/common"
import { and, asc, eq, inArray, isNotNull, isNull, lt, sql, type SQL } from "drizzle-orm"

import type { RetentionAction, RetentionClass } from "@repo/contracts"
import { conversations, escalations, scamSubmissions } from "@repo/db/schema"

import { db, type DbTransaction } from "@/common/database/database.client"
import { retentionDb } from "@/common/database/retention-database.client"

import {
	anonymizeScamSubmissionRows,
	clearEscalationContactRows,
	deleteEscalationRows,
	deleteScamSubmissionRows,
	deleteSessionsWithoutConversations,
	unlinkConversationRows,
} from "./anonymization"
import { CLOSED_CONVERSATION_STATUSES } from "./retention-policy"

export interface ClassStats {
	count: number
	from: Date | null
	to: Date | null
	/** Stored screenshots attached to the eligible submissions (scam_submissions only). */
	images: number
}

export interface ApplyResult {
	createdAt: Date[]
	/** Screenshots removed by this batch. The scam_submission_image_cleanup trigger deletes the bytes. */
	images: number
}

export interface Candidate {
	id: string
	createdAt: Date
}

const CLOSED = [...CLOSED_CONVERSATION_STATUSES]

function toDate(value: unknown): Date | null {
	if (value === null || value === undefined) return null
	return value instanceof Date ? value : new Date(String(value))
}

/**
 * True when the owning Conversation is closed and its legal hold matches `held`.
 * Raw names are used because the subquery is correlated to the outer row through
 * `conversationIdColumn`; every identifier here is a constant, not user input.
 */
function ownerConversationMatches(held: boolean, conversationIdColumn: SQL): SQL {
	return sql`exists (
		select 1 from ${conversations} as owner_conv
		where owner_conv.id = ${conversationIdColumn}
			and owner_conv.status in (${sql.join(
				CLOSED.map(status => sql`${status}`),
				sql`, `
			)})
			and owner_conv.legal_hold = ${held}
	)`
}

/**
 * Eligibility predicates. The counts (preview), the batch selection and the guarded
 * writes all use these, so the preview shows exactly what the run will change.
 */
function conversationEligible(cutoff: Date, held: boolean): SQL | undefined {
	return and(
		lt(conversations.createdAt, cutoff),
		isNull(conversations.anonymizedAt),
		inArray(conversations.status, CLOSED),
		eq(conversations.legalHold, held)
	)
}

function scamSubmissionEligible(
	cutoff: Date,
	held: boolean,
	action: RetentionAction
): SQL | undefined {
	return and(
		lt(scamSubmissions.createdAt, cutoff),
		// A deleted row is gone, so only the anonymize action needs a marker.
		action === "anonymize" ? isNull(scamSubmissions.anonymizedAt) : undefined,
		ownerConversationMatches(held, sql`${scamSubmissions.conversationId}`)
	)
}

/**
 * Escalation contacts. Anonymize clears the stored contact and keeps the escalation;
 * delete removes the escalation row, and its transfers cascade with it.
 */
function escalationEligible(cutoff: Date, held: boolean, action: RetentionAction): SQL | undefined {
	return and(
		lt(escalations.createdAt, cutoff),
		action === "anonymize" ? isNotNull(escalations.contact) : undefined,
		ownerConversationMatches(held, sql`${escalations.conversationId}`)
	)
}

/**
 * Data access for the retention job (ADM-5). Reads and the guarded writes go through
 * `retentionDb`, the least-privilege handle. Legal-hold writes go through the application
 * handle, in the same transaction as their Audit Entry.
 *
 * Messages and tracking lookups are never written here: messages are insert-only and
 * personal data is masked before storage. Anonymizing a Conversation unlinks it from its
 * Customer Session instead.
 */
@Injectable()
export class RetentionRepository {
	/** Runs `fn` in one transaction on the application handle (legal hold). */
	transaction<T>(fn: (tx: DbTransaction) => Promise<T>): Promise<T> {
		return db.transaction(fn)
	}

	async findLegalHold(
		conversationId: string,
		tx: DbTransaction
	): Promise<{ id: string; legalHold: boolean } | null> {
		const [row] = await tx
			.select({ id: conversations.id, legalHold: conversations.legalHold })
			.from(conversations)
			.where(eq(conversations.id, conversationId))
		return row ?? null
	}

	async setLegalHold(conversationId: string, held: boolean, tx: DbTransaction): Promise<void> {
		await tx
			.update(conversations)
			.set({ legalHold: held })
			.where(eq(conversations.id, conversationId))
	}

	/** Count and date range of items past their period, with or without a hold. */
	async countEligible(
		cls: RetentionClass,
		action: RetentionAction,
		cutoff: Date,
		held: boolean
	): Promise<ClassStats> {
		if (cls === "conversations") {
			const [row] = await retentionDb
				.select({
					count: sql<number>`count(*)::int`,
					from: sql<Date | null>`min(${conversations.createdAt})`,
					to: sql<Date | null>`max(${conversations.createdAt})`,
				})
				.from(conversations)
				.where(conversationEligible(cutoff, held))
			return toStats(row)
		}
		if (cls === "scam_submissions") {
			const [row] = await retentionDb
				.select({
					count: sql<number>`count(*)::int`,
					from: sql<Date | null>`min(${scamSubmissions.createdAt})`,
					to: sql<Date | null>`max(${scamSubmissions.createdAt})`,
					images: sql<number>`count(${scamSubmissions.imageRef})::int`,
				})
				.from(scamSubmissions)
				.where(scamSubmissionEligible(cutoff, held, action))
			return toStats(row)
		}
		const [row] = await retentionDb
			.select({
				count: sql<number>`count(*)::int`,
				from: sql<Date | null>`min(${escalations.createdAt})`,
				to: sql<Date | null>`max(${escalations.createdAt})`,
			})
			.from(escalations)
			.where(escalationEligible(cutoff, held, action))
		return toStats(row)
	}

	/** Oldest first, so a partial run removes the items closest to their limit. */
	async listEligible(
		cls: RetentionClass,
		action: RetentionAction,
		cutoff: Date,
		limit: number
	): Promise<Candidate[]> {
		if (cls === "conversations") {
			return retentionDb
				.select({ id: conversations.id, createdAt: conversations.createdAt })
				.from(conversations)
				.where(conversationEligible(cutoff, false))
				.orderBy(asc(conversations.createdAt))
				.limit(limit)
		}
		if (cls === "scam_submissions") {
			return retentionDb
				.select({ id: scamSubmissions.id, createdAt: scamSubmissions.createdAt })
				.from(scamSubmissions)
				.where(scamSubmissionEligible(cutoff, false, action))
				.orderBy(asc(scamSubmissions.createdAt))
				.limit(limit)
		}
		return retentionDb
			.select({ id: escalations.id, createdAt: escalations.createdAt })
			.from(escalations)
			.where(escalationEligible(cutoff, false, action))
			.orderBy(asc(escalations.createdAt))
			.limit(limit)
	}

	/** Conversation ids past the period that a legal hold keeps (capped by the caller). */
	async listHeldConversationIds(cutoff: Date, limit: number): Promise<string[]> {
		const rows = await retentionDb
			.select({ id: conversations.id })
			.from(conversations)
			.where(conversationEligible(cutoff, true))
			.orderBy(asc(conversations.createdAt))
			.limit(limit)
		return rows.map(row => row.id)
	}

	/**
	 * Applies one batch in one transaction. Every write repeats the eligibility predicate,
	 * so a Conversation placed on hold after selection is skipped, not changed.
	 */
	async applyBatch(
		cls: RetentionClass,
		action: RetentionAction,
		ids: string[],
		cutoff: Date,
		now: Date
	): Promise<ApplyResult> {
		if (ids.length === 0) return { createdAt: [], images: 0 }

		// Every change goes through the shared routines in ./anonymization, which ADM-7 also uses.
		if (cls === "conversations") {
			return retentionDb.transaction(async tx => {
				const { changed, sessionIds } = await unlinkConversationRows(
					tx,
					and(inArray(conversations.id, ids), conversationEligible(cutoff, false)),
					now
				)
				await deleteSessionsWithoutConversations(tx, sessionIds)
				return { createdAt: changed.map(row => row.createdAt), images: 0 }
			})
		}

		if (cls === "scam_submissions") {
			const eligible = and(
				inArray(scamSubmissions.id, ids),
				scamSubmissionEligible(cutoff, false, action)
			)
			return retentionDb.transaction(async tx => {
				const result =
					action === "delete"
						? await deleteScamSubmissionRows(tx, eligible)
						: await anonymizeScamSubmissionRows(tx, eligible, now)
				return { createdAt: result.changed.map(row => row.createdAt), images: result.images }
			})
		}

		const eligible = and(inArray(escalations.id, ids), escalationEligible(cutoff, false, action))
		return retentionDb.transaction(async tx => {
			const result =
				action === "delete"
					? await deleteEscalationRows(tx, eligible)
					: await clearEscalationContactRows(tx, eligible, now)
			return { createdAt: result.createdAt, images: 0 }
		})
	}
}

function toStats(
	row: { count: number; from: unknown; to: unknown; images?: number } | undefined
): ClassStats {
	return {
		count: Number(row?.count ?? 0),
		from: toDate(row?.from),
		to: toDate(row?.to),
		images: Number(row?.images ?? 0),
	}
}
