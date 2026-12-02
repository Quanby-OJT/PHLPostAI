import { MockTrackingSource } from "./connectors/mock/mock.connector"
import { FAILURE_THRESHOLD, TrackingCircuitBreaker } from "./tracking-circuit-breaker"
import type { TrackingConnectorSettingsService } from "./tracking-connector-settings.service"
import { TrackingConnectorRegistry } from "./tracking-connector.registry"
import type { TrackingConnectorsRepository } from "./tracking-connectors.repository"
import { TrackingConnectorsService } from "./tracking-connectors.service"

jest.mock("@/config/env.config", () => ({ env: {} }))
jest.mock("@orpc/server", () => ({
	ORPCError: class ORPCError extends Error {
		constructor(
			public readonly code: string,
			options?: { message?: string }
		) {
			super(options?.message ?? code)
		}
	},
}))
jest.mock("./tracking-connectors.repository", () => ({
	TrackingConnectorsRepository: class TrackingConnectorsRepository {},
}))
jest.mock("@/modules/v1/assistant/assistant-settings.service", () => ({
	AssistantSettingsService: class AssistantSettingsService {},
}))

const SETTINGS = {
	activeConnector: "mock",
	timeoutMs: 5000,
	credentialsRef: "TRACKING_PHLPOST_API_KEY",
	breakerWaitSeconds: 60,
	cacheSeconds: 60,
}

describe("TrackingConnectorsService (TRK-3)", () => {
	it("AC3: shows status, success rate, latency percentiles and the last error per connector", async () => {
		const breaker = new TrackingCircuitBreaker(null)
		for (let i = 0; i < FAILURE_THRESHOLD; i += 1) await breaker.recordFailure("mock", "closed")
		const repository = {
			callStats: jest.fn().mockResolvedValue([
				{
					connectorCode: "mock",
					calls: 20,
					successes: 15,
					medianLatencyMs: 40,
					p95LatencyMs: 900,
				},
			]),
			lastErrors: jest.fn().mockResolvedValue([
				{
					connectorCode: "mock",
					message: "No answer within 5000ms",
					at: new Date("2026-12-01T08:00:00Z"),
				},
			]),
		}
		const service = new TrackingConnectorsService(
			new TrackingConnectorRegistry([new MockTrackingSource()]),
			{ get: jest.fn().mockResolvedValue(SETTINGS) } as unknown as TrackingConnectorSettingsService,
			breaker,
			repository as unknown as TrackingConnectorsRepository
		)

		const overview = await service.overview()

		expect(overview.settings).toEqual(SETTINGS)
		expect(overview.connectors).toEqual([
			expect.objectContaining({
				code: "mock",
				active: true,
				breaker: "open",
				consecutiveFailures: FAILURE_THRESHOLD,
				calls: 20,
				successRate: 0.75,
				medianLatencyMs: 40,
				p95LatencyMs: 900,
				lastError: { message: "No answer within 5000ms", at: new Date("2026-12-01T08:00:00Z") },
			}),
		])
	})

	it("shows no rate for a connector with no calls yet", async () => {
		const service = new TrackingConnectorsService(
			new TrackingConnectorRegistry([new MockTrackingSource()]),
			{ get: jest.fn().mockResolvedValue(SETTINGS) } as unknown as TrackingConnectorSettingsService,
			new TrackingCircuitBreaker(null),
			{
				callStats: jest.fn().mockResolvedValue([]),
				lastErrors: jest.fn().mockResolvedValue([]),
			} as unknown as TrackingConnectorsRepository
		)

		expect((await service.overview()).connectors[0]).toEqual(
			expect.objectContaining({ calls: 0, successRate: null, breaker: "closed", lastError: null })
		)
	})
})
