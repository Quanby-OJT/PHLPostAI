import { Injectable } from "@nestjs/common"
import { and, asc, eq, inArray, isNotNull, isNull, lt, sql, type SQL } from "drizzle-orm"

import type { RetentionAction, RetentionClass, RetentionSettings } from "@repo/contracts"
import {
	assistantSettings,
	conversations,
	escalations,
	messages,
	scamSubmissions,
	trackingLookups,
} from "@repo/db/schema"

import { db, type DbTransaction } from "@/common/database/database.client"
import { retentionDb } from "@/common/database/retention-database.client"

import { CLOSED_CONVERSATION_STATUSES, RETENTION_SETTINGS_KEY } from "./retention-policy"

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
 * Eligibility predicates. The counts (preview), the batch selection, and the guarded
 * updates all use these, so what the preview shows is what the run removes.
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

function escalationContactEligible(cutoff: Date, held: boolean): SQL | undefined {
	return and(
		lt(escalations.createdAt, cutoff),
		isNotNull(escalations.contact),
		ownerConversationMatches(held, sql`${escalations.conversationId}`)
	)
}

/**
 * Data access for the retention job (ADM-5). Reads and the anonymizing writes go
 * through `retentionDb`, the least-privilege handle. Settings writes and the
 * legal-hold flag go through the application handle, inside the same transaction
 * as their Audit Entry.
 */
@Injectable()
export class RetentionRepository {
	/** Runs `fn` in one transaction on the application handle (settings and legal hold). */
	transaction<T>(fn: (tx: DbTransaction) => Promise<T>): Promise<T> {
		return db.transaction(fn)
	}

	async readSettingsValue(handle: DbTransaction | typeof db = db): Promise<unknown> {
		const [row] = await handle
			.select({ value: assistantSettings.value })
			.from(assistantSettings)
			.where(eq(assistantSettings.key, RETENTION_SETTINGS_KEY))
		return row?.value
	}

	async writeSettings(
		settings: RetentionSettings,
		updatedBy: string,
		tx: DbTransaction
	): Promise<void> {
		await tx
			.insert(assistantSettings)
			.values({ key: RETENTION_SETTINGS_KEY, value: settings, updatedBy })
			.onConflictDoUpdate({
				target: assistantSettings.key,
				set: { value: settings, updatedBy },
			})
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

	/** Preview and job read the settings through the retention handle. */
	readSettingsForJob(): Promise<unknown> {
		return this.readSettingsValue(retentionDb)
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
			.where(escalationContactEligible(cutoff, held))
		return toStats(row)
	}

	/** Oldest first, so a partial run always removes the items closest to their limit. */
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
			.where(escalationContactEligible(cutoff, false))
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
	 * Applies one batch in one transaction and returns the creation dates of the rows
	 * actually changed. Each UPDATE or DELETE repeats the eligibility predicate, so a
	 * conversation placed on hold after selection is skipped, not anonymized.
	 */
	async applyBatch(
		cls: RetentionClass,
		action: RetentionAction,
		ids: string[],
		cutoff: Date,
		now: Date
	): Promise<ApplyResult> {
		if (ids.length === 0) return { createdAt: [], images: 0 }

		if (cls === "conversations") {
			return retentionDb.transaction(async tx => {
				const changed = await tx
					.update(conversations)
					.set({ anonymizedAt: now })
					.where(and(inArray(conversations.id, ids), conversationEligible(cutoff, false)))
					.returning({ id: conversations.id, createdAt: conversations.createdAt })
				const changedIds = changed.map(row => row.id)
				if (changedIds.length > 0) {
					// Free text and provenance go. The metadata the KPI view reads stays
					// (message role, turn index, category, eligibility, answer kind, session link).
					await tx
						.update(messages)
						.set({
							content: "",
							citations: null,
							groundednessResult: null,
							retrievedChunks: null,
							usedChunks: null,
							traceId: null,
						})
						.where(inArray(messages.conversationId, changedIds))
					await tx
						.update(trackingLookups)
						.set({ trackingNumberHash: "" })
						.where(
							inArray(
								trackingLookups.messageId,
								tx
									.select({ id: messages.id })
									.from(messages)
									.where(inArray(messages.conversationId, changedIds))
							)
						)
				}
				return { createdAt: changed.map(row => row.createdAt), images: 0 }
			})
		}

		if (cls === "scam_submissions") {
			const eligible = and(
				inArray(scamSubmissions.id, ids),
				scamSubmissionEligible(cutoff, false, action)
			)
			// Counted in the same transaction, before the change, so the audit reports the
			// screenshots this batch removed. The trigger does the removal itself.
			return retentionDb.transaction(async tx => {
				const withImage = await tx
					.select({ id: scamSubmissions.id })
					.from(scamSubmissions)
					.where(and(eligible, isNotNull(scamSubmissions.imageRef)))
				if (action === "delete") {
					const removed = await tx
						.delete(scamSubmissions)
						.where(eligible)
						.returning({ createdAt: scamSubmissions.createdAt })
					return { createdAt: removed.map(row => row.createdAt), images: withImage.length }
				}
				// Same change as SCM-5's ScamAssessmentService.anonymizeSubmission. Clearing
				// image_ref makes scam_submission_image_cleanup delete the stored JPEG in this
				// transaction. anonymized_at is the retention marker that stops re-selection.
				const changed = await tx
					.update(scamSubmissions)
					.set({
						contentMasked: "[SUBMISSION ANONYMIZED]",
						extractedUrls: [],
						patternEvidence: null,
						imageRef: null,
						anonymizedAt: now,
						updatedAt: now,
					})
					.where(eligible)
					.returning({ createdAt: scamSubmissions.createdAt })
				return { createdAt: changed.map(row => row.createdAt), images: withImage.length }
			})
		}

		// Escalation contacts: the stored contact is the personal data. The escalation,
		// its status and its outcome note are kept.
		const changed = await retentionDb
			.update(escalations)
			.set({ contact: null, updatedAt: now })
			.where(and(inArray(escalations.id, ids), escalationContactEligible(cutoff, false)))
			.returning({ createdAt: escalations.createdAt })
		return { createdAt: changed.map(row => row.createdAt), images: 0 }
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
