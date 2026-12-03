import { EventService } from "./event.service"

const mockInserted: Record<string, unknown>[] = []

jest.mock("@repo/contracts", () => ({
	...jest.requireActual(
		"../../../../../../packages/contracts/src/modules/v1/analytics/analytics.schema"
	),
	...jest.requireActual(
		"../../../../../../packages/contracts/src/modules/v1/customer/customer.schema"
	),
	...jest.requireActual(
		"../../../../../../packages/contracts/src/modules/v1/scam-reports/scam-reports.schema"
	),
}))
jest.mock("@repo/db/schema", () => ({ interactionEvents: { name: "interaction_events" } }))
jest.mock("@/common/database/database.client", () => ({
	db: {
		insert: () => ({
			values: async (values: Record<string, unknown>) => {
				mockInserted.push(values)
			},
		}),
	},
}))

describe("EventService", () => {
	let service: EventService

	beforeEach(() => {
		service = new EventService()
		mockInserted.length = 0
	})

	it("persists only the event codes and leaves payload empty", async () => {
		await service.record({
			conversationId: "conversation-1",
			kind: "answer_sent",
			category: "tracking",
			language: "en",
			channelCode: "web-widget",
		})

		expect(mockInserted).toEqual([
			{
				conversationId: "conversation-1",
				kind: "answer_sent",
				category: "tracking",
				language: "en",
				channelCode: "web-widget",
				payload: null,
			},
		])
	})

	it("accepts the recorded response time metadata", async () => {
		await service.record({
			conversationId: "conversation-1",
			kind: "answer_sent",
			category: "service-info",
			language: "en",
			channelCode: "web-widget",
			payload: { response_time_ms: 1234 },
		})

		expect(mockInserted[0]?.payload).toEqual({ response_time_ms: 1234 })
	})

	it("records only a validated coarse sentiment label on sentiment events", async () => {
		const input = {
			conversationId: "conversation-1",
			kind: "sentiment_labelled" as const,
			category: "tracking",
			language: "en",
			channelCode: "web-widget",
		}
		await service.record({ ...input, payload: { sentiment: "positive" } })
		expect(mockInserted[0]?.payload).toEqual({ sentiment: "positive" })
		await expect(
			service.record({ ...input, payload: { sentiment: "angry" as never } })
		).rejects.toThrow()
		await expect(service.record({ ...input, payload: { sentiment: "negative" } })).resolves.toBeUndefined()
		await expect(service.record(input)).rejects.toThrow("require a validated sentiment")
		await expect(
			service.record({
				...input,
				kind: "answer_sent",
				payload: { sentiment: "neutral" },
			})
		).rejects.toThrow()
	})

	it("persists only validated scam codes, identifiers and deduplicated public domains", async () => {
		const context = {
			conversationId: "conversation-1",
			kind: "scam_assessed" as const,
			category: "scam",
			language: "en",
			channelCode: "web-widget",
		}
		const payload = {
			submissionId: "eaf081f1-62b7-4ce5-8eca-4eeec87d1cb9",
			riskLevel: "high" as const,
			indicators: ["lookalike_domain", "lookalike_domain"],
			lookalikeDomains: ["example.com", "example.com"],
		}
		for (const lookalikeDomains of [
			["alice.example.com"],
			["https://example.com/path?private=true"],
			["09123456789.com"],
			["192.0.2.1"],
		]) {
			await expect(
				service.record({ ...context, payload: { ...payload, lookalikeDomains } })
			).rejects.toThrow()
		}
		const extra = { ...payload, message: "message text" }
		await expect(service.record({ ...context, payload: extra })).rejects.toThrow()
		expect(mockInserted).toHaveLength(0)
		await service.record({ ...context, payload })
		expect(mockInserted[0]?.payload).toEqual({
			...payload,
			indicators: ["lookalike_domain"],
			lookalikeDomains: ["example.com"],
		})
	})

	it("rejects free-text categories", async () => {
		await expect(
			service.record({
				conversationId: "conversation-1",
				kind: "answer_sent",
				category: "my tracking number is 123",
				language: "en",
				channelCode: "web-widget",
			})
		).rejects.toThrow("validated category code")
		expect(mockInserted).toHaveLength(0)
	})

	it("rejects free-text language and channel values", async () => {
		await expect(
			service.record({
				conversationId: "conversation-1",
				kind: "answer_sent",
				category: "other",
				language: "customer text",
				channelCode: "web-widget",
			})
		).rejects.toThrow("language code")

		await expect(
			service.record({
				conversationId: "conversation-1",
				kind: "answer_sent",
				category: "other",
				language: "en",
				channelCode: "please tell me a secret",
			})
		).rejects.toThrow("channel code")
		expect(mockInserted).toHaveLength(0)
	})
})
