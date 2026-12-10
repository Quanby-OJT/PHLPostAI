import { createHash, randomUUID } from "node:crypto"
import { eq } from "drizzle-orm"

import { db } from "@/common/database/database.client"
import { privacyRequests, users } from "@repo/db/schema"

import { PrivacyRequestsRepository } from "./privacy-requests.repository"
import { PRIVACY_ACCESS_FULFILLED_ACTION, PrivacyRequestsService } from "./privacy-requests.service"

// The package root also loads the ESM-only oRPC contracts, which Jest cannot require.
jest.mock("@repo/contracts", () =>
	jest.requireActual(
		"../../../../../../packages/contracts/src/modules/v1/privacy/privacy-requests.schema.ts"
	)
)
jest.mock("@/config/env.config", () => ({ env: { NODE_ENV: "test" } }))
jest.mock("@/common/audit/audit.service", () => ({ AuditService: class AuditService {} }))
jest.mock("./session-anonymizer.service", () => ({
	SessionAnonymizerService: class SessionAnonymizerService {},
}))
jest.mock("./session-reference.service", () => ({
	SessionReferenceService: class SessionReferenceService {},
}))
jest.mock("./session-data-export.service", () => ({
	SessionDataExportService: class SessionDataExportService {},
}))
// The app's database client reads DATABASE_URL at load time; point it at the test database.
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

const DATABASE_URL = process.env.TEST_DATABASE_URL
const describeWithDatabase = DATABASE_URL ? describe : describe.skip

const sha = (value: string) => createHash("sha256").update(value).digest("hex")

describeWithDatabase("fulfilAccess is one-shot under concurrency (ADM-7)", () => {
	it("produces one file and one audit entry when two fulfilments run at the same time", async () => {
		const staffId = randomUUID()
		await db.insert(users).values({
			id: staffId,
			name: "Concurrency Test",
			email: `${staffId}@test.invalid`,
		})
		const [request] = await db
			.insert(privacyRequests)
			.values({ kind: "access", sessionTokenHash: sha(randomUUID()), status: "received" })
			.returning()
		if (!request) throw new Error("seed failed")

		const writeAudit = jest.fn(async (_entry: { action: string }) => undefined)
		const references = {
			findSessionByTokenHash: jest.fn(async () => ({ id: randomUUID(), tokenHash: "h" })),
		}
		// The build takes a moment, so both fulfilments read the request as received before either marks it.
		const exports = {
			build: jest.fn(async () => {
				await new Promise(resolve => setTimeout(resolve, 50))
				return { conversationCount: 1, messageCount: 2, body: Buffer.from("{}") }
			}),
		}
		const service = new PrivacyRequestsService(
			new PrivacyRequestsRepository(),
			references as never,
			exports as never,
			{} as never,
			{ writeAudit } as never
		)

		const actor = { userId: staffId }
		const outcomes = await Promise.all([
			service.fulfilAccess(request.id, actor),
			service.fulfilAccess(request.id, actor),
		])

		expect(outcomes.map(outcome => outcome.kind).sort()).toEqual(["not_received", "ok"])
		const accessAudits = writeAudit.mock.calls.filter(
			([entry]) => entry.action === PRIVACY_ACCESS_FULFILLED_ACTION
		)
		expect(accessAudits).toHaveLength(1)

		const [stored] = await db
			.select({ status: privacyRequests.status })
			.from(privacyRequests)
			.where(eq(privacyRequests.id, request.id))
		expect(stored?.status).toBe("fulfilled")
	})
})
