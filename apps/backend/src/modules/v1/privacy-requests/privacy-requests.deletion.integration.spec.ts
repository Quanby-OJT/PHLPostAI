import { createHash, randomUUID } from "node:crypto"
import { eq } from "drizzle-orm"

import {
	auditLog,
	conversations,
	customerSessions,
	escalations,
	privacyRequests,
	scamSubmissions,
	users,
} from "@repo/db/schema"

import { AuditService } from "@/common/audit/audit.service"
import { db } from "@/common/database/database.client"

import { PrivacyRequestsRepository } from "./privacy-requests.repository"
import {
	PRIVACY_DELETION_FULFILLED_ACTION,
	PrivacyRequestsService,
} from "./privacy-requests.service"
import { SessionAnonymizerService } from "./session-anonymizer.service"

// The package root also loads the ESM-only oRPC contracts, which Jest cannot require. The two
// schema files this code needs are pure Zod, so load them directly.
jest.mock("@repo/contracts", () => ({
	...jest.requireActual(
		"../../../../../../packages/contracts/src/modules/v1/privacy/privacy-requests.schema.ts"
	),
	...jest.requireActual(
		"../../../../../../packages/contracts/src/modules/v1/retention/retention.schema.ts"
	),
}))
jest.mock("@/config/env.config", () => ({ env: { NODE_ENV: "test" } }))
jest.mock("@repo/auth/audit-sink", () => ({ setAuthAuditSink: () => undefined }))
jest.mock("@/modules/v1/assistant/assistant-settings.service", () => ({
	AssistantSettingsService: class AssistantSettingsService {},
}))
jest.mock("./session-reference.service", () => ({
	SessionReferenceService: class SessionReferenceService {},
}))
jest.mock("./session-data-export.service", () => ({
	SessionDataExportService: class SessionDataExportService {},
}))
// The application handle (table owner) and the retention handle. When
// TEST_RETENTION_DATABASE_URL is set, the retention handle connects as that role, so the suite
// also proves the role has every grant a deletion needs. Otherwise both use TEST_DATABASE_URL.
jest.mock("@/common/database/database.client", () => {
	const { drizzle } = jest.requireActual("drizzle-orm/node-postgres")
	const { schema: dbSchema } = jest.requireActual("@repo/db/schema")
	return {
		db: drizzle({
			connection: {
				connectionString: process.env.TEST_DATABASE_URL ?? "postgres://unused.invalid/db",
				max: 5,
			},
			schema: dbSchema,
		}),
	}
})
jest.mock("@/common/database/retention-database.client", () => {
	const { drizzle } = jest.requireActual("drizzle-orm/node-postgres")
	const { schema: dbSchema } = jest.requireActual("@repo/db/schema")
	return {
		retentionDb: drizzle({
			connection: {
				connectionString:
					process.env.TEST_RETENTION_DATABASE_URL ??
					process.env.TEST_DATABASE_URL ??
					"postgres://unused.invalid/db",
				max: 5,
			},
			schema: dbSchema,
		}),
	}
})

/**
 * Deletion requests against a real Postgres (ADM-7): the request status, the anonymization and
 * the audit entry commit together or not at all, and two parallel fulfilments cannot both run.
 * Needs a database with every migration applied; skipped without TEST_DATABASE_URL.
 */
const DATABASE_URL = process.env.TEST_DATABASE_URL
const describeWithDatabase = DATABASE_URL ? describe : describe.skip

const sha = (value: string) => createHash("sha256").update(value).digest("hex")

describeWithDatabase("fulfilDeletion is atomic and one-shot (ADM-7)", () => {
	const repository = new PrivacyRequestsRepository()
	// Default retention policy: scam submissions and contacts are anonymized, not deleted.
	const anonymizer = new SessionAnonymizerService({
		getRetentionValues: async () => ({}),
	} as never)
	const references = {
		findSessionByTokenHash: async (tokenHash: string) => {
			const [row] = await db
				.select({ id: customerSessions.id })
				.from(customerSessions)
				.where(eq(customerSessions.tokenHash, tokenHash))
			return row ?? null
		},
	}
	const makeService = (audit: Pick<AuditService, "writeAudit">) =>
		new PrivacyRequestsService(
			repository,
			references as never,
			{} as never,
			anonymizer,
			audit as never
		)
	const realAudit = new AuditService()

	async function staff() {
		const id = randomUUID()
		await db.insert(users).values({ id, name: "Deletion Test", email: `${id}@test.invalid` })
		return { userId: id }
	}

	/** A session with one closed and one open Conversation, a scam submission and a contact. */
	async function seed() {
		const tokenHash = sha(`token-${randomUUID()}`)
		const [session] = await db
			.insert(customerSessions)
			.values({ tokenHash, referenceHash: sha(`ref-${randomUUID()}`) })
			.returning()
		if (!session) throw new Error("seed failed")
		const [closed] = await db
			.insert(conversations)
			.values({ customerSessionId: session.id, status: "resolved_by_ai", channelCode: "web" })
			.returning()
		const [open] = await db
			.insert(conversations)
			.values({ customerSessionId: session.id, status: "ai_active", channelCode: "web" })
			.returning()
		if (!closed || !open) throw new Error("seed failed")
		const [scam] = await db
			.insert(scamSubmissions)
			.values({
				conversationId: closed.id,
				kind: "text",
				contentMasked: "pay at https://example.test/x",
				extractedUrls: ["https://example.test/x"],
			})
			.returning()
		const [escalation] = await db
			.insert(escalations)
			.values({
				conversationId: closed.id,
				reason: "customer_request",
				status: "queued",
				contact: "encrypted-contact",
			})
			.returning()
		const [request] = await db
			.insert(privacyRequests)
			.values({ kind: "delete", sessionTokenHash: tokenHash, status: "received" })
			.returning()
		if (!scam || !escalation || !request) throw new Error("seed failed")
		return { session, closed, open, scam, escalation, request }
	}

	async function state(s: Awaited<ReturnType<typeof seed>>) {
		const [session] = await db
			.select()
			.from(customerSessions)
			.where(eq(customerSessions.id, s.session.id))
		const [closed] = await db.select().from(conversations).where(eq(conversations.id, s.closed.id))
		const [open] = await db.select().from(conversations).where(eq(conversations.id, s.open.id))
		const [scam] = await db.select().from(scamSubmissions).where(eq(scamSubmissions.id, s.scam.id))
		const [escalation] = await db
			.select()
			.from(escalations)
			.where(eq(escalations.id, s.escalation.id))
		const [request] = await db
			.select()
			.from(privacyRequests)
			.where(eq(privacyRequests.id, s.request.id))
		const audits = await db.select().from(auditLog).where(eq(auditLog.resourceId, s.request.id))
		return { session, closed, open, scam, escalation, request, audits }
	}

	it("rolls everything back, including the request status, when a step after the anonymization fails", async () => {
		const s = await seed()
		const actor = await staff()
		const failingAudit = {
			writeAudit: jest.fn(async () => {
				throw new Error("audit write failed")
			}),
		}

		await expect(makeService(failingAudit).fulfilDeletion(s.request.id, actor)).rejects.toThrow(
			"audit write failed"
		)

		const after = await state(s)
		expect(after.closed?.customerSessionId).toBe(s.session.id)
		expect(after.closed?.anonymizedAt).toBeNull()
		expect(after.open?.customerSessionId).toBe(s.session.id)
		expect(after.scam?.contentMasked).toBe("pay at https://example.test/x")
		expect(after.scam?.anonymizedAt).toBeNull()
		expect(after.escalation?.contact).toBe("encrypted-contact")
		expect(after.session?.referenceHash).toBe(s.session.referenceHash)
		expect(after.request).toMatchObject({ status: "received", handledBy: null, result: null })
		expect(after.request?.fulfilledAt).toBeNull()
		expect(after.audits).toHaveLength(0)
	})

	it("records the real counts when the same request is retried after a failure", async () => {
		const s = await seed()
		const actor = await staff()
		const failingAudit = {
			writeAudit: jest.fn(async () => {
				throw new Error("audit write failed")
			}),
		}
		await expect(makeService(failingAudit).fulfilDeletion(s.request.id, actor)).rejects.toThrow()

		const outcome = await makeService(realAudit).fulfilDeletion(s.request.id, actor)

		expect(outcome).toMatchObject({
			kind: "ok",
			result: {
				conversations: 1,
				scamSubmissions: 1,
				escalationContacts: 1,
				openConversations: 1,
				heldConversations: 0,
			},
		})
		const after = await state(s)
		expect(after.request).toMatchObject({
			status: "fulfilled",
			handledBy: actor.userId,
			result: { conversations: 1, scamSubmissions: 1, escalationContacts: 1 },
		})
		expect(after.closed?.customerSessionId).toBeNull()
		expect(after.open?.customerSessionId).toBe(s.session.id)
		expect(after.audits).toHaveLength(1)
		expect(after.audits[0]).toMatchObject({
			action: PRIVACY_DELETION_FULFILLED_ACTION,
			after: { conversations: 1, scamSubmissions: 1, escalationContacts: 1, sessionRemoved: false },
		})
	})

	it("lets exactly one of two parallel fulfilments run, and the winner records the real counts", async () => {
		const s = await seed()
		const actor = await staff()
		const service = makeService(realAudit)

		const outcomes = await Promise.all([
			service.fulfilDeletion(s.request.id, actor),
			service.fulfilDeletion(s.request.id, actor),
		])

		expect(outcomes.map(o => o.kind).sort()).toEqual(["not_received", "ok"])
		const winner = outcomes.find(o => o.kind === "ok")
		expect(winner).toMatchObject({
			result: { conversations: 1, scamSubmissions: 1, escalationContacts: 1 },
		})
		const after = await state(s)
		expect(after.request).toMatchObject({
			status: "fulfilled",
			result: { conversations: 1, scamSubmissions: 1, escalationContacts: 1 },
		})
		expect(after.audits).toHaveLength(1)
		expect(after.audits[0]?.after).toMatchObject({ conversations: 1, scamSubmissions: 1 })
	})
})
