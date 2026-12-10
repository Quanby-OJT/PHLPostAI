import { and, eq, inArray, not, sql } from "drizzle-orm"

import type { RetentionAction } from "@repo/contracts"
import { conversations, customerSessions, escalations, scamSubmissions } from "@repo/db/schema"

import type { db, DbTransaction } from "@/common/database/database.client"
import {
	anonymizeScamSubmissionRows,
	clearEscalationContactRows,
	deleteEscalationRows,
	deleteScamSubmissionRows,
	deleteSessionsWithoutConversations,
	unlinkConversationRows,
} from "@/modules/v1/retention/anonymization"
import { CLOSED_CONVERSATION_STATUSES } from "@/modules/v1/retention/retention-policy"

/**
 * Anonymization for one Customer Session (ADM-7). It runs the same shared routines as
 * the daily retention job (retention/anonymization.ts), so the two paths cannot drift.
 * The rule is fixed by the data model: personal data is masked before a message is
 * stored, so messages are insert-only and are never touched here.
 *
 * - Conversations: closed, non-held ones lose the customer link (`customer_session_id`
 *   becomes null) and are marked anonymized. Conversations are never deleted.
 * - Scam Submissions of those Conversations follow the `scam_submissions` action from
 *   Assistant Settings: anonymized, or deleted when the action is `delete`. Screenshots
 *   go with them (the SCM-5 trigger removes the stored image).
 * - Escalation contacts follow the `escalation_contacts` action: the contact is cleared,
 *   or the escalation is deleted when the action is `delete`.
 * - The Customer Session row is deleted only when no Conversation still links to it.
 * - The reference is cleared in every case, so it stops matching at once.
 *
 * Open Conversations and Conversations under a legal hold are skipped and counted.
 * Everything runs in one transaction, so a failure leaves the session as it was.
 */

/** Closed states (DOMAIN-MODEL 5.1), shared with the retention policy. */
const CLOSED = CLOSED_CONVERSATION_STATUSES

export interface SessionAnonymizeActions {
	scamSubmissions: RetentionAction
	escalationContacts: RetentionAction
}

export interface SessionAnonymizeCounts {
	conversations: number
	scamSubmissions: number
	escalationContacts: number
	openConversations: number
	heldConversations: number
	sessionRemoved: boolean
}

export type AnonymizeDb = typeof db

/** Opens its own transaction. Use `anonymizeSessionInTransaction` to join a caller's one. */
export async function anonymizeCustomerSession(
	handle: AnonymizeDb,
	customerSessionId: string,
	now: Date,
	actions: SessionAnonymizeActions
): Promise<SessionAnonymizeCounts> {
	return handle.transaction(tx =>
		anonymizeSessionInTransaction(tx, customerSessionId, now, actions)
	)
}

/**
 * The same work inside a transaction the caller owns, so the caller can commit the request
 * status and its audit entry together with the anonymization (ADM-7 deletion requests).
 */
export async function anonymizeSessionInTransaction(
	tx: DbTransaction,
	customerSessionId: string,
	now: Date,
	actions: SessionAnonymizeActions
): Promise<SessionAnonymizeCounts> {
	const linked = eq(conversations.customerSessionId, customerSessionId)

	const eligible = await tx
		.select({ id: conversations.id })
		.from(conversations)
		.where(and(linked, inArray(conversations.status, CLOSED), eq(conversations.legalHold, false)))
	const eligibleIds = eligible.map(row => row.id)

	const [open] = await tx
		.select({ count: sql<number>`count(*)::int` })
		.from(conversations)
		.where(and(linked, not(inArray(conversations.status, CLOSED))))
	const [held] = await tx
		.select({ count: sql<number>`count(*)::int` })
		.from(conversations)
		.where(and(linked, inArray(conversations.status, CLOSED), eq(conversations.legalHold, true)))

	let scamSubmissionCount = 0
	let escalationContactCount = 0

	if (eligibleIds.length > 0) {
		const scamPredicate = inArray(scamSubmissions.conversationId, eligibleIds)
		const scam =
			actions.scamSubmissions === "delete"
				? await deleteScamSubmissionRows(tx, scamPredicate)
				: await anonymizeScamSubmissionRows(tx, scamPredicate, now)
		scamSubmissionCount = scam.changed.length

		const escalationPredicate = inArray(escalations.conversationId, eligibleIds)
		const escalationResult =
			actions.escalationContacts === "delete"
				? await deleteEscalationRows(tx, escalationPredicate)
				: await clearEscalationContactRows(tx, escalationPredicate, now)
		escalationContactCount = escalationResult.createdAt.length

		await unlinkConversationRows(tx, inArray(conversations.id, eligibleIds), now)
	}

	// The reference stops matching whatever happens to the session row.
	await tx
		.update(customerSessions)
		.set({ referenceHash: null })
		.where(eq(customerSessions.id, customerSessionId))

	await deleteSessionsWithoutConversations(tx, [customerSessionId])
	const [stillThere] = await tx
		.select({ id: customerSessions.id })
		.from(customerSessions)
		.where(eq(customerSessions.id, customerSessionId))

	return {
		conversations: eligibleIds.length,
		scamSubmissions: scamSubmissionCount,
		escalationContacts: escalationContactCount,
		openConversations: Number(open?.count ?? 0),
		heldConversations: Number(held?.count ?? 0),
		sessionRemoved: stillThere === undefined,
	}
}
