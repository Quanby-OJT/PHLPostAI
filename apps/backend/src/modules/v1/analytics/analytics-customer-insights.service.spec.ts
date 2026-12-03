import {
	AnalyticsCustomerInsightsService,
	concernPeriodBounds,
	embedConcernTexts,
	helpfulRatingShare,
	risingCategoryRows,
	sentimentShares,
	topConcernRows,
} from "./analytics-customer-insights.service"

jest.mock("@nestjs/schedule", () => ({ Cron: () => () => undefined }))
jest.mock("drizzle-orm", () => ({
	sql: (parts: TemplateStringsArray) => parts.join("?"),
	and: jest.fn(),
	desc: jest.fn(),
	eq: jest.fn(),
	gte: jest.fn(),
	inArray: jest.fn(),
	lt: jest.fn(),
}))
jest.mock("drizzle-orm/pg-core", () => ({
	alias: (_table: unknown, name: string) =>
		new Proxy({} as Record<string, unknown>, { get: (_target, key) => `${name}.${String(key)}` }),
}))
jest.mock("@repo/db/schema", () => ({
	interactionEvents: { payload: "payload", kind: "kind", occurredAt: "occurredAt" },
	feedback: { rating: "rating", conversationId: "conversationId" },
	conversations: { createdAt: "createdAt", id: "id" },
	messages: {},
}))
jest.mock("@/common/database/database.client", () => ({
	db: { execute: jest.fn(), select: jest.fn() },
}))
jest.mock("@/modules/v1/assistant/assistant-settings.service", () => ({
	AssistantSettingsService: class AssistantSettingsService {},
}))
jest.mock("@/modules/v1/corpus/rag-gateway.service", () => ({
	RagGatewayService: class RagGatewayService {},
}))
jest.mock("./event.service", () => ({ EventService: class EventService {} }))

const execute = jest.requireMock("@/common/database/database.client").db.execute as jest.Mock
const select = jest.requireMock("@/common/database/database.client").db.select as jest.Mock

describe("ANL-4 customer insight calculations", () => {
	beforeEach(() => {
		execute.mockReset()
		select.mockReset()
	})

	it("flags only categories whose weekly rise exceeds the configured percent", () => {
		expect(
			risingCategoryRows(
				[
					{ category: "rates", count: 13 },
					{ category: "tracking", count: 11 },
					{ category: "scam", count: 5 },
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
			{ category: "scam", count: 5, previousCount: 0, changePercent: 100, startDate: "2026-11-30" },
		])
	})

	it("does not flag percentage spikes until a category reaches the minimum volume", () => {
		expect(
			risingCategoryRows(
				[{ category: "rates", count: 4 }],
				[{ category: "rates", count: 0 }],
				20,
				"2026-11-30"
			)
		).toEqual([])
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
				topic: "tracking concern 1 (en)",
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
			{ topic: "rates concern 1 (en)", category: "rates", language: "en", count: 1, change: 1 },
		])
	})

	it("caps embedding requests and reports RAG unavailability without throwing", async () => {
		const embed = jest.fn().mockImplementation(async (batch: string[]) => ({
			embeddings: batch.map(() => [1, 0]),
		}))
		const onUnavailable = jest.fn()
		const texts = Array.from({ length: 401 }, (_, index) => `question ${index}`)
		const result = await embedConcernTexts(texts, embed, onUnavailable)
		expect(result.available).toBe(true)
		expect(embed).toHaveBeenCalledTimes(2)
		expect(embed.mock.calls.reduce((total, [batch]) => total + batch.length, 0)).toBe(400)

		const cause = new Error("RAG offline")
		const failed = await embedConcernTexts(
			["customer question"],
			jest.fn().mockRejectedValue(cause),
			onUnavailable
		)
		expect(failed).toEqual({ available: false, vectors: new Map() })
		expect(onUnavailable).toHaveBeenCalledWith(cause)
	})

	it("keeps dashboard metrics available when customer-concern embeddings fail", async () => {
		const query = (rows: unknown[]) => {
			const builder: Record<string, unknown> = {}
			for (const method of ["from", "where", "groupBy", "orderBy", "limit", "innerJoin"]) {
				builder[method] = jest.fn(() => builder)
			}
			builder.then = (resolve: (value: unknown) => unknown, reject: (error: unknown) => unknown) =>
				Promise.resolve(rows).then(resolve, reject)
			return builder
		}
		const now = new Date()
		select
			.mockImplementationOnce(() => query([{ label: "positive", count: 2 }]))
			.mockImplementationOnce(() => query([]))
			.mockImplementationOnce(() =>
				query(
					Array.from({ length: 201 }, (_, index) => ({
						text: `masked question ${index}`,
						category: "tracking",
						language: "en",
						askedAt: now,
					}))
				)
			)
			.mockImplementationOnce(() => query([]))
			.mockImplementationOnce(() => query([{ category: "rates", count: 5 }]))
			.mockImplementationOnce(() => query([{ category: "rates", count: 0 }]))
		const rag = { embedGapQuestions: jest.fn().mockRejectedValue(new Error("RAG unavailable")) }
		const settings = { getSettingValue: jest.fn().mockResolvedValue(20) }
		const service = new AnalyticsCustomerInsightsService(
			{} as never,
			rag as never,
			settings as never
		)
		const errorLog = jest.spyOn(
			(service as never as { logger: { error: jest.Mock } }).logger,
			"error"
		)

		const result = await service.getCustomerInsights({
			startDate: now.toISOString().slice(0, 10),
			endDate: now.toISOString().slice(0, 10),
		} as never)
		expect(result.concernsAvailable).toBe(false)
		expect(result.concernsSampled).toBe(true)
		expect(result.topConcerns).toEqual([])
		expect(result.sentiment[0]).toMatchObject({ label: "positive", count: 2 })
		expect(result.risingCategories).toHaveLength(1)
		expect(rag.embedGapQuestions.mock.calls[0]?.[0].texts).toHaveLength(200)
		expect(errorLog).toHaveBeenCalledWith(expect.stringContaining("RAG unavailable"))
		errorLog.mockRestore()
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
		expect(execute.mock.calls[0]?.[0]).toContain("'contact_captured'")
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
