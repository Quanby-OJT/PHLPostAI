import type { AuditService } from "@/common/audit/audit.service"

import type { PrivacyRequestRow, PrivacyRequestsRepository } from "./privacy-requests.repository"
import {
	PRIVACY_ACCESS_FULFILLED_ACTION,
	PRIVACY_DELETION_FULFILLED_ACTION,
	PRIVACY_LOOKUP_ACTION,
	PRIVACY_REQUEST_CREATED_ACTION,
	PrivacyRequestsService,
} from "./privacy-requests.service"
import type { SessionAnonymizerService } from "./session-anonymizer.service"
import type { SessionDataExportService } from "./session-data-export.service"
import type { SessionReferenceService } from "./session-reference.service"

// The package root also loads the ESM-only oRPC contracts, which Jest cannot require.
// The privacy-requests schema file is pure Zod, so load it directly.
jest.mock("@repo/contracts", () =>
	jest.requireActual(
		"../../../../../../packages/contracts/src/modules/v1/privacy/privacy-requests.schema.ts"
	)
)
jest.mock("@/common/database/database.client", () => ({ db: {} }))
jest.mock("@/config/env.config", () => ({ env: { NODE_ENV: "test" } }))
jest.mock("./session-anonymizer.service", () => ({
	SessionAnonymizerService: class SessionAnonymizerService {},
}))

const STAFF = { userId: "11111111-1111-4111-8111-111111111111" }
const REQUEST_ID = "22222222-2222-4222-8222-222222222222"
const SESSION = { id: "33333333-3333-4333-8333-333333333333", tokenHash: "tokenhash" }
const NOW = new Date("2026-12-03T00:00:00Z")
const ZERO = {
	conversations: 0,
	scamSubmissions: 0,
	escalationContacts: 0,
	openConversations: 0,
	heldConversations: 0,
}

function row(overrides: Partial<PrivacyRequestRow> = {}): PrivacyRequestRow {
	return {
		id: REQUEST_ID,
		kind: "delete",
		sessionTokenHash: SESSION.tokenHash,
		status: "received",
		handledBy: null,
		fulfilledAt: null,
		result: null,
		createdAt: NOW,
		updatedAt: NOW,
		...overrides,
	} as PrivacyRequestRow
}

const TX = { transaction: "handle" }

function setup(request: PrivacyRequestRow | undefined = row()) {
	const repository = {
		insert: jest.fn(async (kind: string, tokenHash: string) =>
			row({ kind: kind as PrivacyRequestRow["kind"], sessionTokenHash: tokenHash })
		),
		findById: jest.fn(async () => request),
		list: jest.fn(async () => []),
		markFulfilled: jest.fn(async () => true),
		claimForFulfilment: jest.fn(async () => true),
		recordResult: jest.fn(async () => undefined),
	} as unknown as jest.Mocked<PrivacyRequestsRepository>
	const references = {
		findSession: jest.fn(async (reference: string) => (reference === "KNOWN" ? SESSION : null)),
		findSessionByTokenHash: jest.fn(async () => ({ id: SESSION.id })),
		clear: jest.fn(async () => undefined),
		issue: jest.fn(),
	} as unknown as jest.Mocked<SessionReferenceService>
	const exports = {
		build: jest.fn(async () => ({
			body: Buffer.from("{}"),
			conversationCount: 2,
			messageCount: 5,
		})),
	} as unknown as jest.Mocked<SessionDataExportService>
	const anonymize = jest.fn(async (_sessionId: string, _now: Date) => ({
		conversations: 2,
		scamSubmissions: 1,
		escalationContacts: 0,
		openConversations: 0,
		heldConversations: 0,
		sessionRemoved: true,
	}))
	// The anonymizer service opens the transaction; the tests hand the callback a stand-in handle.
	const anonymizer = {
		inTransaction: jest.fn(async (work: (tx: unknown, run: typeof anonymize) => unknown) =>
			work(TX, anonymize)
		),
	} as unknown as jest.Mocked<SessionAnonymizerService>
	const audit = {
		writeAudit: jest.fn(async () => undefined),
	} as unknown as jest.Mocked<AuditService>
	const service = new PrivacyRequestsService(repository, references, exports, anonymizer, audit)
	return { service, repository, references, exports, anonymizer, anonymize, audit }
}

function auditedActions(audit: jest.Mocked<AuditService>): string[] {
	return audit.writeAudit.mock.calls.map(([entry]) => entry.action)
}

describe("PrivacyRequestsService (ADM-7)", () => {
	describe("lookup", () => {
		it("reports only whether a reference matches, and audits without the reference", async () => {
			const { service, audit } = setup()
			await expect(service.lookup("KNOWN", STAFF)).resolves.toBe(true)
			await expect(service.lookup("NOPE", STAFF)).resolves.toBe(false)
			const entries = audit.writeAudit.mock.calls.map(([entry]) => entry)
			expect(entries.every(entry => entry.action === PRIVACY_LOOKUP_ACTION)).toBe(true)
			expect(JSON.stringify(entries)).not.toContain("KNOWN")
			expect(JSON.stringify(entries)).not.toContain("NOPE")
		})
	})

	describe("create", () => {
		it("matches nothing for an unknown reference and records no request (AC: no data found)", async () => {
			const { service, repository, audit } = setup()
			await expect(service.create({ kind: "access", reference: "NOPE" }, STAFF)).resolves.toEqual({
				kind: "not_found",
			})
			expect(repository.insert).not.toHaveBeenCalled()
			expect(audit.writeAudit).not.toHaveBeenCalled()
		})

		it("records the request against the session's token hash, and audits its id and kind only", async () => {
			const { service, repository, audit } = setup()
			const outcome = await service.create({ kind: "delete", reference: "KNOWN" }, STAFF)
			expect(outcome.kind).toBe("ok")
			expect(repository.insert).toHaveBeenCalledWith("delete", SESSION.tokenHash)
			expect(auditedActions(audit)).toEqual([PRIVACY_REQUEST_CREATED_ACTION])
			expect(JSON.stringify(audit.writeAudit.mock.calls)).not.toContain("KNOWN")
		})
	})

	describe("fulfilAccess", () => {
		it("produces the session's file and marks the request fulfilled (AC: access)", async () => {
			const { service, repository, exports, audit } = setup(row({ kind: "access" }))
			const outcome = await service.fulfilAccess(REQUEST_ID, STAFF, NOW)
			expect(outcome.kind).toBe("ok")
			expect(exports.build).toHaveBeenCalledWith(SESSION.id, NOW)
			expect(repository.markFulfilled).toHaveBeenCalledWith(
				REQUEST_ID,
				STAFF.userId,
				{ ...ZERO, conversations: 2 },
				NOW
			)
			expect(auditedActions(audit)).toEqual([PRIVACY_ACCESS_FULFILLED_ACTION])
		})

		it("does not mark fulfilled when the file cannot be built", async () => {
			const { service, repository, exports } = setup(row({ kind: "access" }))
			exports.build.mockRejectedValueOnce(new Error("db down"))
			await expect(service.fulfilAccess(REQUEST_ID, STAFF, NOW)).rejects.toThrow("db down")
			expect(repository.markFulfilled).not.toHaveBeenCalled()
		})

		it("refuses a deletion request and an already fulfilled one", async () => {
			const wrong = setup(row({ kind: "delete" }))
			await expect(wrong.service.fulfilAccess(REQUEST_ID, STAFF, NOW)).resolves.toEqual({
				kind: "wrong_kind",
				expected: "access",
			})
			const done = setup(row({ kind: "access", status: "fulfilled" }))
			await expect(done.service.fulfilAccess(REQUEST_ID, STAFF, NOW)).resolves.toEqual({
				kind: "not_received",
			})
		})
	})

	describe("fulfilDeletion", () => {
		it("anonymizes the session at once and fulfils, with the counts in the audit (AC: delete)", async () => {
			const { service, anonymize, repository, audit } = setup()
			const outcome = await service.fulfilDeletion(REQUEST_ID, STAFF, NOW)
			expect(anonymize).toHaveBeenCalledWith(SESSION.id, NOW)
			expect(outcome).toMatchObject({ kind: "ok", sessionRemoved: true })
			expect(repository.claimForFulfilment).toHaveBeenCalledWith(TX, REQUEST_ID, STAFF.userId, NOW)
			expect(repository.recordResult).toHaveBeenCalledWith(TX, REQUEST_ID, {
				conversations: 2,
				scamSubmissions: 1,
				escalationContacts: 0,
				openConversations: 0,
				heldConversations: 0,
			})
			expect(repository.markFulfilled).not.toHaveBeenCalled()
			expect(auditedActions(audit)).toEqual([PRIVACY_DELETION_FULFILLED_ACTION])
			expect(audit.writeAudit.mock.calls[0]?.[0]?.after).toMatchObject({
				sessionRemoved: true,
				scamSubmissions: 1,
			})
		})

		it("skips held and open Conversations, reports them, and still fulfils (AC: audit counts)", async () => {
			const { service, repository, anonymize, audit } = setup()
			anonymize.mockResolvedValueOnce({
				conversations: 1,
				scamSubmissions: 0,
				escalationContacts: 0,
				openConversations: 1,
				heldConversations: 1,
				sessionRemoved: false,
			})
			const outcome = await service.fulfilDeletion(REQUEST_ID, STAFF, NOW)
			expect(outcome).toMatchObject({
				kind: "ok",
				sessionRemoved: false,
				result: { openConversations: 1, heldConversations: 1 },
			})
			expect(repository.recordResult).toHaveBeenCalled()
			expect(audit.writeAudit.mock.calls[0]?.[0]?.after).toMatchObject({
				openConversations: 1,
				heldConversations: 1,
				sessionRemoved: false,
			})
		})

		it("treats a missing session as nothing held, and fulfils", async () => {
			const { service, references, anonymize, repository } = setup()
			references.findSessionByTokenHash.mockResolvedValueOnce(null)
			const outcome = await service.fulfilDeletion(REQUEST_ID, STAFF, NOW)
			expect(anonymize).not.toHaveBeenCalled()
			expect(outcome).toMatchObject({ kind: "ok", sessionRemoved: false })
			expect(repository.recordResult).toHaveBeenCalledWith(TX, REQUEST_ID, ZERO)
		})

		it("refuses an access request", async () => {
			const { service, anonymizer } = setup(row({ kind: "access" }))
			await expect(service.fulfilDeletion(REQUEST_ID, STAFF, NOW)).resolves.toEqual({
				kind: "wrong_kind",
				expected: "delete",
			})
			expect(anonymizer.inTransaction).not.toHaveBeenCalled()
		})

		it("writes the audit entry on the same transaction handle as the anonymization", async () => {
			const { service, audit } = setup()
			await service.fulfilDeletion(REQUEST_ID, STAFF, NOW)
			expect(audit.writeAudit.mock.calls[0]?.[1]).toBe(TX)
		})

		it("does nothing when another caller already claimed the request", async () => {
			const { service, repository, anonymize, audit } = setup()
			repository.claimForFulfilment.mockResolvedValueOnce(false)
			await expect(service.fulfilDeletion(REQUEST_ID, STAFF, NOW)).resolves.toEqual({
				kind: "not_received",
			})
			expect(anonymize).not.toHaveBeenCalled()
			expect(repository.recordResult).not.toHaveBeenCalled()
			expect(audit.writeAudit).not.toHaveBeenCalled()
		})

		it("lets a failure in the transaction propagate, with no result and no audit written after it", async () => {
			const { service, repository, anonymize, audit } = setup()
			anonymize.mockRejectedValueOnce(new Error("write failed"))
			await expect(service.fulfilDeletion(REQUEST_ID, STAFF, NOW)).rejects.toThrow("write failed")
			expect(repository.recordResult).not.toHaveBeenCalled()
			expect(audit.writeAudit).not.toHaveBeenCalled()
		})
	})
})
