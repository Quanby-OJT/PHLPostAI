import {
	AnalyticsCustomerInsightsService,
	concernPeriodBounds,
	helpfulRatingShare,
	risingCategoryRows,
	sentimentShares,
	topConcernRows,
} from "./analytics-customer-insights.service"

jest.mock("@nestjs/schedule", () => ({ Cron: () => () => undefined }))
jest.mock("drizzle-orm", () => ({ sql: (parts: TemplateStringsArray) => parts.join("?") }))
jest.mock("@repo/db/schema", () => ({}))
jest.mock("@/common/database/database.client", () => ({ db: { execute: jest.fn() } }))
jest.mock("@/modules/v1/assistant/assistant-settings.service", () => ({
	AssistantSettingsService: class AssistantSettingsService {},
}))
jest.mock("@/modules/v1/corpus/rag-gateway.service", () => ({
	RagGatewayService: class RagGatewayService {},
}))
jest.mock("./event.service", () => ({ EventService: class EventService {} }))

const execute = jest.requireMock("@/common/database/database.client").db.execute as jest.Mock

describe("ANL-4 customer insight calculations", () => {
	beforeEach(() => execute.mockReset())

	it("flags only categories whose weekly rise exceeds the configured percent", () => {
		expect(
			risingCategoryRows(
				[
					{ category: "rates", count: 13 },
					{ category: "tracking", count: 11 },
					{ category: "scam", count: 2 },
				],
				[
					{ category: "rates", count: 10 },
					{ category: "tracking", count: 10 },
					{ category: "scam", count: 0 },
				],
				30,
				"2026-11-30"
			)
		).toEqual([
			{ category: "scam", count: 2, previousCount: 0, changePercent: 100, startDate: "2026-11-30" },
		])
	})

	it("calculates sentiment and helpful-rating shares from aggregate counts", () => {
		expect(
			sentimentShares([
				{ label: "positive", count: 3 },
				{ label: "negative", count: 1 },
			])
		).toEqual([
			{ label: "positive", count: 3, share: 0.75 },
			{ label: "neutral", count: 0, share: 0 },
			{ label: "negative", count: 1, share: 0.25 },
		])
		expect(
			helpfulRatingShare([
				{ rating: "yes", count: 3 },
				{ rating: "no", count: 1 },
			])
		).toBe(0.75)
		expect(helpfulRatingShare([])).toBeNull()
	})

	it("returns topic counts and changes for the same clustered topic across periods", () => {
		expect(
			topConcernRows(
				[
					{ text: "Where is my parcel?", category: "tracking", language: "en", vector: [1, 0, 0] },
					{
						text: "Track my delayed parcel",
						category: "tracking",
						language: "en",
						vector: [1, 0, 0],
					},
					{
						text: "Parcel tracking status",
						category: "tracking",
						language: "en",
						vector: [1, 0, 0],
					},
				],
				[{ text: "How to track parcel?", category: "tracking", language: "en", vector: [1, 0, 0] }]
			)
		).toEqual([
			{
				topic: "Where is my parcel?",
				category: "tracking",
				language: "en",
				count: 3,
				change: 2,
			},
		])
	})

	it("uses immediately preceding equivalent period bounds for inclusive Manila dates", () => {
		const bounds = concernPeriodBounds({ startDate: "2026-11-10", endDate: "2026-11-12" } as never)
		expect(bounds.currentStart.toISOString()).toBe("2026-11-09T16:00:00.000Z")
		expect(bounds.currentEnd.toISOString()).toBe("2026-11-12T16:00:00.000Z")
		expect(bounds.previousStart.toISOString()).toBe("2026-11-06T16:00:00.000Z")
		expect(bounds.previousEnd).toEqual(bounds.currentStart)
	})

	it("includes topics appearing or disappearing between the periods", () => {
		expect(
			topConcernRows(
				[{ text: "New fee question", category: "rates", language: "en", vector: [1, 0, 0] }],
				[
					{ text: "Old delivery issue", category: "tracking", language: "en", vector: [0, 1, 0] },
					{ text: "Old parcel delay", category: "tracking", language: "en", vector: [0, 1, 0] },
				]
			)
		).toEqual([
			{ topic: "New fee question", category: "rates", language: "en", count: 1, change: 1 },
			{ topic: "Old delivery issue", category: "tracking", language: "en", count: 0, change: -2 },
		])
	})

	it("labels each pending closed conversation once and writes a non-text event", async () => {
		execute
			.mockResolvedValueOnce({
				rows: [
					{
						conversationId: "c-1",
						category: "rates",
						language: "en",
						channelCode: "web-widget",
						transcript: "masked customer transcript",
					},
				],
			})
			.mockResolvedValueOnce({ rows: [] })
		const events = { record: jest.fn().mockResolvedValue(undefined) }
		const rag = { labelConversationSentiment: jest.fn().mockResolvedValue("negative") }
		const settings = { getSettingValue: jest.fn() }
		const service = new AnalyticsCustomerInsightsService(
			events as never,
			rag as never,
			settings as never
		)

		expect(await service.labelClosedConversations()).toEqual({ labelled: 1, failed: 0 })
		expect(rag.labelConversationSentiment).toHaveBeenCalledWith(
			expect.objectContaining({
				transcript: "masked customer transcript",
				principal: "analytics-sentiment-job",
			})
		)
		expect(events.record).toHaveBeenCalledWith(
			expect.objectContaining({
				conversationId: "c-1",
				kind: "sentiment_labelled",
				payload: { sentiment: "negative" },
			})
		)
		expect(await service.labelClosedConversations()).toEqual({ labelled: 0, failed: 0 })
	})

	it("does not record a label when the model call fails", async () => {
		execute.mockResolvedValueOnce({
			rows: [
				{
					conversationId: "c-2",
					category: "other",
					language: "en",
					channelCode: "web-widget",
					transcript: "masked",
				},
			],
		})
		const events = { record: jest.fn() }
		const rag = {
			labelConversationSentiment: jest.fn().mockRejectedValue(new Error("provider unavailable")),
		}
		const service = new AnalyticsCustomerInsightsService(events as never, rag as never, {} as never)

		expect(await service.labelClosedConversations()).toEqual({ labelled: 0, failed: 1 })
		expect(events.record).not.toHaveBeenCalled()
	})
})
