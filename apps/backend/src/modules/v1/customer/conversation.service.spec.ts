import { ConversationService } from "./conversation.service"

jest.mock("@repo/contracts", () => ({}))
jest.mock("../analytics/event.service", () => ({ EventService: class {} }))
jest.mock("@repo/db/schema", () => ({
	conversations: {
		name: "conversations",
		id: "id",
		customerSessionId: "customer_session_id",
		status: "status",
		channelCode: "channel_code",
	},
	customerSessions: { id: "id", language: "language" },
	inquiryCategories: { code: "code", isEligible: "is_eligible", isActive: "is_active" },
	messages: {
		name: "messages",
		id: "id",
		conversationId: "conversation_id",
		turnIndex: "turn_index",
		inquiryCategory: "inquiry_category",
		role: "role",
	},
}))

jest.mock("drizzle-orm", () => ({
	and: (...parts: unknown[]) => ({ and: parts }),
	eq: (column: unknown, value: unknown) => ({ eq: [column, value] }),
	desc: (column: unknown) => ({ desc: column }),
	sql: () => "sql-fragment",
}))

const inserted: { table: string; values: Record<string, unknown> }[] = []
let maxTurnIndex: number | null = null
let insertCounter = 0
let lockedConversationStatus = "ai_active"
let categoryRows: { code: string; isEligible: boolean; isActive: boolean }[] = []
let lockedMessageRow: Record<string, unknown> | null = null
const messageUpdates: Record<string, unknown>[] = []

function chainedInsert(table?: { name?: string }) {
	return {
		values: (values: Record<string, unknown>) => {
			insertCounter += 1
			inserted.push({ table: table?.name ?? "messages", values })
			return {
				returning: async () => [
					{
						id: table?.name === "conversations" ? "conversation-1" : `message-${insertCounter}`,
						createdAt: new Date("2026-11-23T00:00:00.000Z"),
					},
				],
			}
		},
	}
}

const tx = {
	select: (selection: Record<string, unknown> = {}) => {
		if ("status" in selection) {
			return {
				from: () => ({
					where: () => ({ for: async () => [{ status: lockedConversationStatus }] }),
				}),
			}
		}
		if ("nextTurn" in selection) {
			return { from: () => ({ where: async () => [{ nextTurn: (maxTurnIndex ?? -1) + 1 }] }) }
		}
		if ("isEligible" in selection) {
			return {
				from: () => ({
					where: () => ({
						limit: async () => categoryRows,
					}),
				}),
			}
		}
		if ("channelCode" in selection) {
			return {
				from: () => ({
					innerJoin: () => ({
						where: () => ({ limit: async () => [{ channelCode: "web-widget", language: "en" }] }),
					}),
				}),
			}
		}
		if ("category" in selection) {
			return {
				from: () => ({
					where: () => ({
						orderBy: () => ({ limit: async () => [{ category: "rates" }] }),
					}),
				}),
			}
		}
		if (Object.keys(selection).length === 0) {
			return {
				from: () => ({
					where: () => ({ for: async () => (lockedMessageRow ? [lockedMessageRow] : []) }),
				}),
			}
		}
		throw new Error("Unexpected transaction select")
	},
	insert: chainedInsert,
	update: () => ({
		set: (values: Record<string, unknown>) => {
			messageUpdates.push(values)
			return { where: async () => undefined }
		},
	}),
}
jest.mock("@/common/database/database.client", () => ({
	db: {
		transaction: async (callback: (tx: unknown) => Promise<unknown>) => callback(tx),
		insert: () => ({
			values: (values: Record<string, unknown>) => {
				inserted.push({ table: "conversations", values })
				return {
					returning: async () => [{ id: "conversation-1", ...values, createdAt: new Date() }],
				}
			},
		}),
		select: () => ({
			from: () => ({ where: () => ({ limit: async () => ownedRows }) }),
		}),
		update: () => ({ set: () => ({ where: async () => undefined }) }),
	},
}))

let ownedRows: unknown[] = []

describe("ConversationService (CNV-1 sole writer)", () => {
	let service: ConversationService
	let eventService: { record: jest.Mock }

	beforeEach(() => {
		eventService = { record: jest.fn().mockResolvedValue(undefined) }
		service = new ConversationService(eventService as never)
		inserted.length = 0
		insertCounter = 0
		maxTurnIndex = null
		lockedConversationStatus = "ai_active"
		ownedRows = []
		categoryRows = [{ code: "other", isEligible: false, isActive: true }]
		lockedMessageRow = null
		messageUpdates.length = 0
	})

	describe("opening a customer conversation", () => {
		it("keys the row to the session, not a user, and starts in ai_active", async () => {
			await service.startCustomerConversation({
				customerSessionId: "session-1",
				channelCode: "web",
				language: "en",
			})

			expect(inserted[0]).toEqual({
				table: "conversations",
				values: {
					userId: null,
					customerSessionId: "session-1",
					channelCode: "web",
					status: "ai_active",
				},
			})
			expect(eventService.record).toHaveBeenCalledWith(
				{
					conversationId: "conversation-1",
					kind: "conversation_started",
					category: "other",
					language: "en",
					channelCode: "web",
				},
				tx
			)
		})
	})

	describe("ownership", () => {
		it("returns a conversation that belongs to the session", async () => {
			ownedRows = [{ id: "conversation-1", customerSessionId: "session-1" }]

			expect(await service.findOwnedByCustomerSession("conversation-1", "session-1")).toMatchObject(
				{ id: "conversation-1" }
			)
		})

		it("returns null for another session's conversation", async () => {
			ownedRows = []

			expect(await service.findOwnedByCustomerSession("conversation-1", "other-session")).toBeNull()
		})
	})

	describe("recording a turn (AC3: the stored Message holds the masked form)", () => {
		it("does not append an AI answer after an escalation has been requested", async () => {
			lockedConversationStatus = "escalation_requested"

			await expect(
				service.recordTurn({
					conversationId: "conversation-1",
					maskedQuery: "question",
					answer: "late AI reply",
					answerKind: "answer",
				})
			).rejects.toThrow("A human agent has been requested")
			expect(inserted).toHaveLength(0)
		})

		it("writes the customer turn with exactly the masked text it was handed", async () => {
			await service.recordTurn({
				conversationId: "conversation-1",
				maskedQuery: "my number is [PHONE] and my email is [EMAIL]",
				answer: "Here is the answer.",
				answerKind: "answer",
			})

			const customerTurn = inserted[0]?.values
			expect(customerTurn?.content).toBe("my number is [PHONE] and my email is [EMAIL]")
			expect(customerTurn?.sender).toBe("customer")
			// The template's column is kept in step so the staff history reader
			// does not have to know which path wrote the row.
			expect(customerTurn?.role).toBe("user")
		})

		it("writes the assistant turn with its answer kind and citations", async () => {
			const citations = [{ chunkId: "chunk-1", documentId: "document-1" }]

			await service.recordTurn({
				conversationId: "conversation-1",
				maskedQuery: "how much is express mail",
				answer: "165 pesos.",
				answerKind: "answer",
				citations,
				tokenUsage: { totalTokens: 42 },
				modelUsed: "gpt-4o-mini",
			})

			const assistantTurn = inserted[1]?.values
			expect(assistantTurn).toMatchObject({
				role: "assistant",
				sender: "assistant",
				answerKind: "answer",
				content: "165 pesos.",
				citations,
				modelUsed: "gpt-4o-mini",
			})
		})

		it("returns both message ids from the one transaction", async () => {
			const result = await service.recordTurn({
				conversationId: "conversation-1",
				maskedQuery: "q",
				answer: "a",
				answerKind: "answer",
			})

			expect(result).toEqual({
				customerMessageId: "message-1",
				assistantMessageId: "message-2",
			})
			expect(
				eventService.record.mock.calls.filter(([event]) => event.kind === "message_received")
			).toHaveLength(1)
			expect(eventService.record).toHaveBeenCalledWith(
				{
					conversationId: "conversation-1",
					kind: "answer_classified",
					category: "other",
					language: "en",
					channelCode: "web-widget",
					payload: {
						answerKind: "answer",
						eligible: false,
						turnIndex: 0,
					},
				},
				tx
			)
			expect(eventService.record).toHaveBeenCalledWith(
				{
					conversationId: "conversation-1",
					kind: "message_received",
					category: "other",
					language: "en",
					channelCode: "web-widget",
					payload: { eligible: false, failed: false, turnIndex: 0 },
				},
				tx
			)
			expect(eventService.record).toHaveBeenCalledWith(
				{
					conversationId: "conversation-1",
					kind: "answer_sent",
					category: "other",
					language: "en",
					channelCode: "web-widget",
					payload: {
						answerKind: "answer",
						eligible: false,
						turnIndex: 0,
					},
				},
				tx
			)
		})

		it("numbers the first turn of a conversation from zero", async () => {
			maxTurnIndex = null

			await service.recordTurn({
				conversationId: "conversation-1",
				maskedQuery: "q",
				answer: "a",
				answerKind: "answer",
			})

			expect(inserted[0]?.values.turnIndex).toBe(0)
			expect(inserted[1]?.values.turnIndex).toBe(1)
		})

		it("records structured scam metadata once and preserves turn indexes on other events", async () => {
			const payload = {
				submissionId: "00000000-0000-4000-8000-000000000001",
				riskLevel: "high" as const,
				indicators: ["payment_request"],
				lookalikeDomains: ["parcel-alert.example"],
			}
			await service.recordTurn({
				conversationId: "conversation-1",
				maskedQuery: "q",
				answer: "a",
				answerKind: "tool",
				additionalEventKinds: ["scam_assessed", "tracking_lookup"],
				additionalEvents: [{ kind: "scam_assessed", payload }],
			})

			expect(
				jest
					.mocked(eventService.record)
					.mock.calls.filter(([event]) => event.kind === "scam_assessed")
			).toEqual([[expect.objectContaining({ kind: "scam_assessed", payload }), tx]])
			expect(eventService.record).toHaveBeenCalledWith(
				expect.objectContaining({ kind: "tracking_lookup", payload: { turnIndex: 0 } }),
				tx
			)
		})

		it("appends after the existing turns when the conversation continues", async () => {
			maxTurnIndex = 3

			await service.recordTurn({
				conversationId: "conversation-1",
				maskedQuery: "q",
				answer: "a",
				answerKind: "answer",
			})

			expect(inserted[0]?.values.turnIndex).toBe(4)
			expect(inserted[1]?.values.turnIndex).toBe(5)
		})

		it("stores customer messages during handoff without creating an assistant turn", async () => {
			lockedConversationStatus = "agent_active"

			const result = await service.recordCustomerMessage({
				conversationId: "conversation-1",
				customerSessionId: "session-1",
				maskedQuery: "Where is [TRACKING_NUMBER]?",
			})

			expect(result).toMatchObject({ id: "message-1", turnIndex: 0 })
			expect(inserted).toEqual([
				{
					table: "messages",
					values: expect.objectContaining({
						role: "user",
						sender: "customer",
						content: "Where is [TRACKING_NUMBER]?",
						turnIndex: 0,
					}),
				},
			])
		})

		it("stores human replies with sender agent and the assigned agent id", async () => {
			lockedConversationStatus = "agent_active"

			const result = await service.postAgentMessage(tx as never, {
				conversationId: "conversation-1",
				agentId: "agent-1",
				content: "Your parcel is on the way.",
			})

			expect(result).toMatchObject({ sender: "agent", content: "Your parcel is on the way." })
			expect(inserted[0]?.values).toMatchObject({
				role: "assistant",
				sender: "agent",
				agentId: "agent-1",
				content: "Your parcel is on the way.",
			})
		})

		it("rejects a human reply after the conversation is no longer agent-active", async () => {
			lockedConversationStatus = "resolved_by_agent"

			await expect(
				service.postAgentMessage(tx as never, {
					conversationId: "conversation-1",
					agentId: "agent-1",
					content: "Late reply",
				})
			).rejects.toThrow("This conversation is not active with an agent")
			expect(inserted).toHaveLength(0)
		})

		it("records a refusal as its own answer kind", async () => {
			await service.recordTurn({
				conversationId: "conversation-1",
				maskedQuery: "",
				answer: "I can't help with that request.",
				answerKind: "refusal",
			})

			expect(inserted[1]?.values.answerKind).toBe("refusal")
		})

		it("runs the caller's hook inside the same transaction with both message ids (TRK-1)", async () => {
			const onRecorded = jest.fn().mockResolvedValue(undefined)

			await service.recordTurn({
				conversationId: "conversation-1",
				maskedQuery: "where is [TRACKING_NUMBER]",
				answer: "Status: In transit",
				answerKind: "tool",
				onRecorded,
			})

			expect(onRecorded).toHaveBeenCalledWith(tx, {
				customerMessageId: "message-1",
				assistantMessageId: "message-2",
			})
			expect(inserted[1]?.values.answerKind).toBe("tool")
		})
	})

	describe("CNV-2: category and eligibility are stored as they are at that moment", () => {
		const TURN = {
			conversationId: "conversation-1",
			maskedQuery: "how much is postage",
			answer: "165 pesos.",
			answerKind: "answer" as const,
		}

		it("AC1: copies the category's current eligibility onto the customer message", async () => {
			categoryRows = [{ code: "rates", isEligible: true, isActive: true }]

			await service.recordTurn({ ...TURN, inquiryCategory: "rates", language: "fil" })

			expect(inserted[0]?.values).toEqual(
				expect.objectContaining({ inquiryCategory: "rates", isEligible: true, language: "fil" })
			)
		})

		it("AC3: stores the new setting after eligibility changes", async () => {
			categoryRows = [{ code: "rates", isEligible: false, isActive: true }]

			await service.recordTurn({ ...TURN, inquiryCategory: "rates" })

			expect(inserted[0]?.values).toEqual(
				expect.objectContaining({ inquiryCategory: "rates", isEligible: false })
			)
		})

		it("AC2: stores an unknown category as other and not eligible", async () => {
			categoryRows = []

			await service.recordTurn({ ...TURN, inquiryCategory: "refunds" })

			expect(inserted[0]?.values).toEqual(
				expect.objectContaining({ inquiryCategory: "other", isEligible: false })
			)
		})

		it("stores an inactive category as other and not eligible", async () => {
			categoryRows = [{ code: "rates", isEligible: true, isActive: false }]

			await service.recordTurn({ ...TURN, inquiryCategory: "rates" })

			expect(inserted[0]?.values).toEqual(
				expect.objectContaining({ inquiryCategory: "other", isEligible: false })
			)
		})

		it("uses the session's language when none was detected", async () => {
			categoryRows = [{ code: "rates", isEligible: true, isActive: true }]

			await service.recordTurn({ ...TURN, inquiryCategory: "rates" })

			expect(inserted[0]?.values.language).toBe("en")
		})
	})

	describe("escalation analytics event", () => {
		it("records the event with the last inquiry category and conversation context", async () => {
			await service.markEscalationRequested(tx as never, "conversation-1")

			expect(eventService.record).toHaveBeenCalledWith(
				{
					conversationId: "conversation-1",
					kind: "escalated",
					category: "rates",
					language: "en",
					channelCode: "web-widget",
				},
				tx
			)
		})
	})

	describe("marking an inaccurate answer (ANL-8)", () => {
		it("stores the note and actor as an annotation without editing message content", async () => {
			lockedMessageRow = {
				id: "message-1",
				conversationId: "conversation-1",
				role: "assistant",
				inquiryCategory: "rates",
				language: "en",
				content: "Stored answer remains unchanged",
				flaggedInaccurateAt: null,
			}

			const marked = await service.markAnswerInaccurate({
				messageId: "message-1",
				userId: "reviewer-1",
				note: "The rate is outdated",
			})

			expect(messageUpdates).toEqual([
				expect.objectContaining({ flaggedBy: "reviewer-1", flagNote: "The rate is outdated" }),
			])
			expect(marked).toMatchObject({
				messageId: "message-1",
				conversationId: "conversation-1",
				category: "rates",
				language: "en",
				note: "The rate is outdated",
			})
			expect(marked.flaggedAt).toEqual(expect.any(String))
		})

		it("does not allow a message to be marked twice", async () => {
			lockedMessageRow = {
				id: "message-1",
				role: "assistant",
				flaggedInaccurateAt: new Date("2026-12-01T00:00:00.000Z"),
			}

			await expect(
				service.markAnswerInaccurate({
					messageId: "message-1",
					userId: "reviewer-1",
					note: "Incorrect",
				})
			).rejects.toThrow("already marked inaccurate")
			expect(messageUpdates).toHaveLength(0)
		})
	})
})
