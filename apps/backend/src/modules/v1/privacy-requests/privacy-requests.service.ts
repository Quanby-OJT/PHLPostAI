import { Injectable } from "@nestjs/common"

import type { PrivacyRequestKind, PrivacyRequestResult } from "@repo/contracts"

import { AuditService } from "@/common/audit/audit.service"

import { PrivacyRequestsRepository, type PrivacyRequestRow } from "./privacy-requests.repository"
import { SessionAnonymizerService } from "./session-anonymizer.service"
import { SessionDataExportService } from "./session-data-export.service"
import { SessionReferenceService } from "./session-reference.service"

/** Audit actions (ADM-7). Entries carry counts and ids, never the reference or any content. */
export const PRIVACY_LOOKUP_ACTION = "privacy.request.lookup"
export const PRIVACY_REQUEST_CREATED_ACTION = "privacy.request.created"
export const PRIVACY_ACCESS_FULFILLED_ACTION = "privacy.request.access_fulfilled"
export const PRIVACY_DELETION_FULFILLED_ACTION = "privacy.request.deletion_fulfilled"

export interface StaffActor {
	userId: string
}

export type CreateRequestOutcome =
	| { kind: "ok"; request: PrivacyRequestRow }
	| { kind: "not_found" }

export type FulfilOutcome<T> =
	| ({ kind: "ok" } & T)
	| { kind: "not_found" }
	| { kind: "wrong_kind"; expected: PrivacyRequestKind }
	| { kind: "not_received" }

export interface AccessFile {
	request: PrivacyRequestRow
	filename: string
	body: Buffer
}

export interface DeletionOutcome {
	request: PrivacyRequestRow
	result: PrivacyRequestResult
	sessionRemoved: boolean
}

/** Counts for a session that no longer exists: nothing to delete. */
const NOTHING_HELD: PrivacyRequestResult = {
	conversations: 0,
	scamSubmissions: 0,
	escalationContacts: 0,
	openConversations: 0,
	heldConversations: 0,
}

/**
 * Access and deletion requests (ADM-7, TS §4.4 and §4.21). A request is found by the
 * customer's Session Reference, the only link to their data. An access request
 * produces a file; a deletion runs the session anonymization at once and is audited
 * with its counts. Open and held Conversations are skipped and reported.
 */
@Injectable()
export class PrivacyRequestsService {
	constructor(
		private readonly repository: PrivacyRequestsRepository,
		private readonly references: SessionReferenceService,
		private readonly exports: SessionDataExportService,
		private readonly anonymizer: SessionAnonymizerService,
		private readonly auditService: AuditService
	) {}

	/** Whether the reference matches any data. Audited; returns nothing else. */
	async lookup(reference: string, actor: StaffActor): Promise<boolean> {
		const session = await this.references.findSession(reference)
		await this.auditService.writeAudit({
			actorId: actor.userId,
			actorType: "user",
			action: PRIVACY_LOOKUP_ACTION,
			resourceType: "session_reference",
			resourceId: null,
			after: { found: session !== null },
		})
		return session !== null
	}

	async create(
		input: { kind: PrivacyRequestKind; reference: string },
		actor: StaffActor
	): Promise<CreateRequestOutcome> {
		const session = await this.references.findSession(input.reference)
		if (!session) return { kind: "not_found" }
		const request = await this.repository.insert(input.kind, session.tokenHash)
		await this.auditService.writeAudit({
			actorId: actor.userId,
			actorType: "user",
			action: PRIVACY_REQUEST_CREATED_ACTION,
			resourceType: "privacy_request",
			resourceId: request.id,
			after: { kind: request.kind },
		})
		return { kind: "ok", request }
	}

	list(): Promise<PrivacyRequestRow[]> {
		return this.repository.list()
	}

	/**
	 * Fulfils an access request: builds the session's conversations as a file, then
	 * marks the request fulfilled and audits it. A failed build leaves it received.
	 */
	async fulfilAccess(
		id: string,
		actor: StaffActor,
		now: Date = new Date()
	): Promise<FulfilOutcome<AccessFile>> {
		const request = await this.repository.findById(id)
		if (!request) return { kind: "not_found" }
		if (request.kind !== "access") return { kind: "wrong_kind", expected: "access" }
		if (request.status !== "received") return { kind: "not_received" }

		const session = await this.references.findSessionByTokenHash(request.sessionTokenHash)
		const file = await this.exports.build(session?.id ?? null, now)

		const marked = await this.repository.markFulfilled(
			id,
			actor.userId,
			{ ...NOTHING_HELD, conversations: file.conversationCount },
			now
		)
		if (!marked) return { kind: "not_received" }

		await this.auditService.writeAudit({
			actorId: actor.userId,
			actorType: "user",
			action: PRIVACY_ACCESS_FULFILLED_ACTION,
			resourceType: "privacy_request",
			resourceId: id,
			after: { conversations: file.conversationCount, messages: file.messageCount },
		})

		return {
			kind: "ok",
			request: { ...request, status: "fulfilled", handledBy: actor.userId, fulfilledAt: now },
			filename: `phlpost-access-${id}.json`,
			body: file.body,
		}
	}

	/**
	 * Fulfils a deletion request: anonymizes the session at once and audits the counts.
	 * Open and held Conversations are left as they are and reported in the result.
	 */
	async fulfilDeletion(
		id: string,
		actor: StaffActor,
		now: Date = new Date()
	): Promise<FulfilOutcome<DeletionOutcome>> {
		const request = await this.repository.findById(id)
		if (!request) return { kind: "not_found" }
		if (request.kind !== "delete") return { kind: "wrong_kind", expected: "delete" }
		if (request.status !== "received") return { kind: "not_received" }

		const session = await this.references.findSessionByTokenHash(request.sessionTokenHash)

		// One transaction for the whole deletion: claim the request, anonymize, store the real
		// counts, write the audit entry. A failure rolls all of it back and the request stays
		// `received`, so a retry reports the real counts. A parallel caller waits on the claim,
		// then finds the request fulfilled and anonymizes nothing.
		const done = await this.anonymizer.inTransaction(async (tx, anonymize) => {
			if (!(await this.repository.claimForFulfilment(tx, id, actor.userId, now))) return null

			const counts = session ? await anonymize(session.id, now) : null
			const result: PrivacyRequestResult = counts
				? {
						conversations: counts.conversations,
						scamSubmissions: counts.scamSubmissions,
						escalationContacts: counts.escalationContacts,
						openConversations: counts.openConversations,
						heldConversations: counts.heldConversations,
					}
				: NOTHING_HELD
			const sessionRemoved = counts?.sessionRemoved ?? false

			await this.repository.recordResult(tx, id, result)
			await this.auditService.writeAudit(
				{
					actorId: actor.userId,
					actorType: "user",
					action: PRIVACY_DELETION_FULFILLED_ACTION,
					resourceType: "privacy_request",
					resourceId: id,
					after: { ...result, sessionRemoved },
				},
				tx
			)
			return { result, sessionRemoved }
		})
		if (!done) return { kind: "not_received" }
		const { result, sessionRemoved } = done

		return {
			kind: "ok",
			request: {
				...request,
				status: "fulfilled",
				handledBy: actor.userId,
				fulfilledAt: now,
				result,
			},
			result,
			sessionRemoved,
		}
	}
}
