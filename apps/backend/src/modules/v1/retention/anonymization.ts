import { and, inArray, isNotNull, sql, type SQL } from "drizzle-orm"

import { conversations, customerSessions, escalations, scamSubmissions } from "@repo/db/schema"

import type { DbTransaction } from "@/common/database/database.client"

/**
 * Shared anonymization routines (ADM-5, notes item 6). ADM-5's daily run and ADM-7's
 * per-session request both call these, so the rule lives in one place.
 *
 * The caller passes the eligibility predicate (closed, not on hold, past its period, or
 * in one customer session). These functions only change the rows that predicate selects,
 * and run inside the caller's transaction.
 *
 * Messages and tracking lookups are never changed here: messages are insert-only, and
 * personal data is masked before storage.
 */

export const SUBMISSION_ANONYMIZED_TEXT = "[SUBMISSION ANONYMIZED]"

export interface Changed {
	createdAt: Date[]
}

/**
 * Unlinks Conversations from their Customer Session and marks them anonymized.
 * Returns the sessions they were linked to, so the caller can delete the ones left unused.
 */
export async function unlinkConversationRows(
	tx: DbTransaction,
	eligible: SQL | undefined,
	now: Date
): Promise<{ changed: Array<{ id: string; createdAt: Date }>; sessionIds: string[] }> {
	const targets = await tx
		.select({ id: conversations.id, sessionId: conversations.customerSessionId })
		.from(conversations)
		.where(eligible)
	const changed = await tx
		.update(conversations)
		.set({ customerSessionId: null, anonymizedAt: now })
		.where(eligible)
		.returning({ id: conversations.id, createdAt: conversations.createdAt })
	const changedIds = new Set(changed.map(row => row.id))
	const sessionIds = [
		...new Set(
			targets
				.filter(target => changedIds.has(target.id) && target.sessionId !== null)
				.map(target => target.sessionId as string)
		),
	]
	return { changed, sessionIds }
}

/**
 * Deletes the given Customer Sessions, but only those no Conversation still links to.
 * The conversations foreign key cascades, so this check is what keeps live chats intact.
 */
export async function deleteSessionsWithoutConversations(
	tx: DbTransaction,
	sessionIds: string[]
): Promise<void> {
	if (sessionIds.length === 0) return
	await tx.delete(customerSessions).where(
		and(
			inArray(customerSessions.id, sessionIds),
			sql`not exists (
				select 1 from ${conversations} as linked
				where linked.customer_session_id = ${customerSessions.id}
			)`
		)
	)
}

/**
 * Scam Submissions: the text, links and pattern evidence are cleared, and image_ref is
 * cleared. Clearing image_ref makes SCM-5's scam_submission_image_cleanup trigger delete
 * the stored JPEG in this transaction (same change as SCM-5's anonymizeSubmission).
 * Returns the number of screenshots attached to the selected rows, counted before the change.
 */
export async function anonymizeScamSubmissionRows(
	tx: DbTransaction,
	eligible: SQL | undefined,
	now: Date
): Promise<{ changed: Array<{ createdAt: Date }>; images: number }> {
	const withImage = await tx
		.select({ id: scamSubmissions.id })
		.from(scamSubmissions)
		.where(and(eligible, isNotNull(scamSubmissions.imageRef)))
	const changed = await tx
		.update(scamSubmissions)
		.set({
			contentMasked: SUBMISSION_ANONYMIZED_TEXT,
			extractedUrls: [],
			patternEvidence: null,
			imageRef: null,
			anonymizedAt: now,
			updatedAt: now,
		})
		.where(eligible)
		.returning({ createdAt: scamSubmissions.createdAt })
	return { changed, images: withImage.length }
}

/** Scam Submissions, deleted as configured. The trigger removes their screenshots. */
export async function deleteScamSubmissionRows(
	tx: DbTransaction,
	eligible: SQL | undefined
): Promise<{ changed: Array<{ createdAt: Date }>; images: number }> {
	const withImage = await tx
		.select({ id: scamSubmissions.id })
		.from(scamSubmissions)
		.where(and(eligible, isNotNull(scamSubmissions.imageRef)))
	const removed = await tx
		.delete(scamSubmissions)
		.where(eligible)
		.returning({ createdAt: scamSubmissions.createdAt })
	return { changed: removed, images: withImage.length }
}

/** Escalation contacts: the stored contact is cleared; the escalation and its notes stay. */
export async function clearEscalationContactRows(
	tx: DbTransaction,
	eligible: SQL | undefined,
	now: Date
): Promise<Changed> {
	const changed = await tx
		.update(escalations)
		.set({ contact: null, updatedAt: now })
		.where(and(eligible, isNotNull(escalations.contact)))
		.returning({ createdAt: escalations.createdAt })
	return { createdAt: changed.map(row => row.createdAt) }
}

/** Escalations deleted as configured. Their transfers cascade with them. */
export async function deleteEscalationRows(
	tx: DbTransaction,
	eligible: SQL | undefined
): Promise<Changed> {
	const removed = await tx
		.delete(escalations)
		.where(eligible)
		.returning({ createdAt: escalations.createdAt })
	return { createdAt: removed.map(row => row.createdAt) }
}
