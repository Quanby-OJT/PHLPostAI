import { createHash, randomUUID } from "node:crypto"
import { eq, inArray } from "drizzle-orm"
import { drizzle } from "drizzle-orm/node-postgres"
import { Pool } from "pg"

import {
	conversations,
	customerSessions,
	escalations,
	messages,
	scamSubmissionImages,
	scamSubmissions,
	schema,
} from "@repo/db/schema"

// The retention policy reads its schema from the contracts package, whose oRPC entry is ESM-only
// and cannot load under Jest. The retention schema file is pure Zod, so load it directly.
jest.mock("@repo/contracts", () =>
	jest.requireActual(
		"../../../../../../packages/contracts/src/modules/v1/retention/retention.schema.ts"
	)
)

import { anonymizeCustomerSession, type AnonymizeDb } from "./session-anonymizer"

/**
 * Runs the session anonymization against a real Postgres (ADM-7). It needs a database
 * with every migration applied and is skipped without TEST_DATABASE_URL, so the unit
 * run stays database-free. Use a database that is created fresh for the run.
 */
const DATABASE_URL = process.env.TEST_DATABASE_URL
const describeWithDatabase = DATABASE_URL ? describe : describe.skip

const sha = (value: string) => createHash("sha256").update(value).digest("hex")

const ANONYMIZE_ALL = { scamSubmissions: "anonymize", escalationContacts: "anonymize" } as const
const DELETE_ALL = { scamSubmissions: "delete", escalationContacts: "delete" } as const

describeWithDatabase("anonymizeCustomerSession against Postgres (ADM-7)", () => {
	let pool: Pool
	let database: AnonymizeDb

	beforeAll(() => {
		pool = new Pool({ connectionString: DATABASE_URL, max: 2 })
		database = drizzle({ client: pool, schema }) as unknown as AnonymizeDb
	})

	afterAll(async () => {
		await pool.end()
	})

	async function newSession(label: string) {
		const [row] = await (database as ReturnType<typeof drizzle<typeof schema>>)
			.insert(customerSessions)
			.values({
				tokenHash: sha(`token-${label}-${randomUUID()}`),
				referenceHash: sha(`ref-${label}-${randomUUID()}`),
			})
			.returning()
		if (!row) throw new Error("seed failed")
		return row
	}

	async function newConversation(
		sessionId: string,
		status: NonNullable<typeof conversations.$inferInsert.status>,
		legalHold = false
	) {
		const [row] = await (database as ReturnType<typeof drizzle<typeof schema>>)
			.insert(conversations)
			.values({ customerSessionId: sessionId, status, legalHold, channelCode: "web" })
			.returning()
		if (!row) throw new Error("seed failed")
		return row
	}

	async function newMessage(conversationId: string, content: string) {
		const [row] = await (database as ReturnType<typeof drizzle<typeof schema>>)
			.insert(messages)
			.values({ conversationId, role: "user", sender: "customer", content, turnIndex: 0 })
			.returning()
		if (!row) throw new Error("seed failed")
		return row
	}

	async function newScamWithImage(conversationId: string) {
		const db = database as ReturnType<typeof drizzle<typeof schema>>
		const [image] = await db
			.insert(scamSubmissionImages)
			.values({ image: Buffer.from("jpeg-bytes") })
			.returning()
		if (!image) throw new Error("seed failed")
		const [submission] = await db
			.insert(scamSubmissions)
			.values({
				conversationId,
				kind: "image",
				contentMasked: "pasted text with a link",
				extractedUrls: ["https://example.test/pay"],
				imageRef: image.id,
				patternEvidence: { matchedPatternId: "p1", score: 0.9 } as never,
			})
			.returning()
		if (!submission) throw new Error("seed failed")
		return { submission, imageId: image.id }
	}

	async function newEscalation(conversationId: string) {
		const [row] = await (database as ReturnType<typeof drizzle<typeof schema>>)
			.insert(escalations)
			.values({
				conversationId,
				reason: "customer_request",
				status: "queued",
				contact: "encrypted-contact",
			})
			.returning()
		if (!row) throw new Error("seed failed")
		return row
	}

	it("unlinks closed conversations, anonymizes scam data and contacts, skips open and held, and leaves messages alone", async () => {
		const db = database as ReturnType<typeof drizzle<typeof schema>>
		const target = await newSession("target")
		const control = await newSession("control")

		const closed = await newConversation(target.id, "resolved_by_ai")
		const closedMessage = await newMessage(closed.id, "masked: my number is [PHONE]")
		const { submission, imageId } = await newScamWithImage(closed.id)
		const escalation = await newEscalation(closed.id)

		const open = await newConversation(target.id, "ai_active")
		await newMessage(open.id, "still chatting")

		const held = await newConversation(target.id, "resolved_by_agent", true)
		const { submission: heldSubmission } = await newScamWithImage(held.id)

		const controlClosed = await newConversation(control.id, "resolved_by_ai")

		const now = new Date("2026-12-03T00:00:00Z")
		const counts = await anonymizeCustomerSession(database, target.id, now, ANONYMIZE_ALL)

		expect(counts).toEqual({
			conversations: 1,
			scamSubmissions: 1,
			escalationContacts: 1,
			openConversations: 1,
			heldConversations: 1,
			sessionRemoved: false,
		})

		// Conversations: link removed and marked; the rest of the row is unchanged.
		const [closedAfter] = await db
			.select()
			.from(conversations)
			.where(eq(conversations.id, closed.id))
		expect(closedAfter?.customerSessionId).toBeNull()
		expect(closedAfter?.anonymizedAt).not.toBeNull()

		// Messages are insert-only and are never blanked.
		const [messageAfter] = await db.select().from(messages).where(eq(messages.id, closedMessage.id))
		expect(messageAfter?.content).toBe("masked: my number is [PHONE]")

		// Scam submission: placeholder, evidence cleared, image gone.
		const [scamAfter] = await db
			.select()
			.from(scamSubmissions)
			.where(eq(scamSubmissions.id, submission.id))
		expect(scamAfter?.contentMasked).toBe("[SUBMISSION ANONYMIZED]")
		expect(scamAfter?.extractedUrls).toEqual([])
		expect(scamAfter?.patternEvidence).toBeNull()
		expect(scamAfter?.imageRef).toBeNull()
		expect(
			await db.select().from(scamSubmissionImages).where(eq(scamSubmissionImages.id, imageId))
		).toHaveLength(0)

		// Escalation: contact cleared, escalation kept.
		const [escalationAfter] = await db
			.select()
			.from(escalations)
			.where(eq(escalations.id, escalation.id))
		expect(escalationAfter?.contact).toBeNull()
		expect(escalationAfter?.status).toBe("queued")

		// Open and held conversations, and their scam data, are untouched.
		const [openAfter] = await db.select().from(conversations).where(eq(conversations.id, open.id))
		expect(openAfter?.customerSessionId).toBe(target.id)
		const [heldAfter] = await db.select().from(conversations).where(eq(conversations.id, held.id))
		expect(heldAfter?.customerSessionId).toBe(target.id)
		expect(heldAfter?.legalHold).toBe(true)
		const [heldScamAfter] = await db
			.select()
			.from(scamSubmissions)
			.where(eq(scamSubmissions.id, heldSubmission.id))
		expect(heldScamAfter?.contentMasked).toBe("pasted text with a link")

		// The session row stays because open and held conversations still link to it.
		// Its reference is cleared either way.
		const [targetAfter] = await db
			.select()
			.from(customerSessions)
			.where(eq(customerSessions.id, target.id))
		expect(targetAfter?.referenceHash).toBeNull()

		// The control session is not in scope at all.
		const [controlAfter] = await db
			.select()
			.from(conversations)
			.where(eq(conversations.id, controlClosed.id))
		expect(controlAfter?.customerSessionId).toBe(control.id)
	})

	it("is repeatable: a second run changes nothing and reports the same skips", async () => {
		const db = database as ReturnType<typeof drizzle<typeof schema>>
		const target = await newSession("repeat")
		await newConversation(target.id, "abandoned")
		await newConversation(target.id, "ai_active")

		const first = await anonymizeCustomerSession(database, target.id, new Date(), ANONYMIZE_ALL)
		const second = await anonymizeCustomerSession(database, target.id, new Date(), ANONYMIZE_ALL)
		expect(first).toMatchObject({ conversations: 1, openConversations: 1, sessionRemoved: false })
		expect(second).toMatchObject({
			conversations: 0,
			scamSubmissions: 0,
			escalationContacts: 0,
			openConversations: 1,
			sessionRemoved: false,
		})
		expect(
			await db.select().from(customerSessions).where(eq(customerSessions.id, target.id))
		).toHaveLength(1)
	})

	it("removes the session row once no conversation still links to it", async () => {
		const db = database as ReturnType<typeof drizzle<typeof schema>>
		const target = await newSession("gone")
		const only = await newConversation(target.id, "contact_captured")
		await newMessage(only.id, "a closed chat")

		const counts = await anonymizeCustomerSession(database, target.id, new Date(), ANONYMIZE_ALL)
		expect(counts).toMatchObject({
			conversations: 1,
			openConversations: 0,
			heldConversations: 0,
			sessionRemoved: true,
		})
		expect(
			await db.select().from(customerSessions).where(eq(customerSessions.id, target.id))
		).toHaveLength(0)

		// The conversation survives, unlinked: it is no longer reachable from any session.
		const [orphan] = await db
			.select()
			.from(conversations)
			.where(inArray(conversations.id, [only.id]))
		expect(orphan?.customerSessionId).toBeNull()
	})

	it("deletes scam submissions, screenshots and escalations when the settings say delete, and unlinks the conversation", async () => {
		const db = database as ReturnType<typeof drizzle<typeof schema>>
		const target = await newSession("delete-setting")
		const closed = await newConversation(target.id, "resolved_by_ai")
		const { submission, imageId } = await newScamWithImage(closed.id)
		const escalation = await newEscalation(closed.id)

		const counts = await anonymizeCustomerSession(
			database,
			target.id,
			new Date("2026-12-03T00:00:00Z"),
			DELETE_ALL
		)

		expect(counts).toMatchObject({
			conversations: 1,
			scamSubmissions: 1,
			escalationContacts: 1,
			sessionRemoved: true,
		})
		expect(await db.select().from(scamSubmissions).where(eq(scamSubmissions.id, submission.id))).toEqual([])
		expect(await db.select().from(escalations).where(eq(escalations.id, escalation.id))).toEqual([])
		expect(
			await db.select().from(scamSubmissionImages).where(eq(scamSubmissionImages.id, imageId))
		).toEqual([])
		const [conversation] = await db.select().from(conversations).where(eq(conversations.id, closed.id))
		expect(conversation?.customerSessionId).toBeNull()
		expect(conversation?.anonymizedAt).not.toBeNull()
	})
})
