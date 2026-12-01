import type { TrackingConnectorSettings } from "@repo/contracts"

import type { IntegrationLogService } from "@/common/integration-log/integration-log.service"
import type { RedisClient } from "@/common/redis/redis.provider"

import { MockTrackingSource } from "./connectors/mock/mock.connector"
import { FAILURE_THRESHOLD, TrackingCircuitBreaker } from "./tracking-circuit-breaker"
import type { TrackingConnectorSettingsService } from "./tracking-connector-settings.service"
import { TrackingConnectorRegistry } from "./tracking-connector.registry"
import { TrackingLookupGateway } from "./tracking-lookup.gateway"
import { TrackingResultCache } from "./tracking-result-cache"
import type { TrackingSource } from "./tracking-source"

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
jest.mock("@/common/integration-log/integration-log.service", () => ({
	IntegrationLogService: class IntegrationLogService {},
}))
jest.mock("@/modules/v1/assistant/assistant-settings.service", () => ({
	AssistantSettingsService: class AssistantSettingsService {},
}))

/** Just enough of ioredis for the breaker and the cache. */
function fakeRedis(): RedisClient {
	const strings = new Map<string, string>()
	const hashes = new Map<string, Record<string, string>>()
	return {
		hgetall: async (key: string) => ({ ...(hashes.get(key) ?? {}) }),
		hset: async (key: string, value: Record<string, string>) => {
			hashes.set(key, { ...(hashes.get(key) ?? {}), ...value })
			return 1
		},
		del: async (...keys: string[]) => {
			keys.forEach(key => {
				strings.delete(key)
				hashes.delete(key)
			})
			return keys.length
		},
		get: async (key: string) => strings.get(key) ?? null,
		set: async (key: string, value: string, ...args: unknown[]) => {
			if (args.includes("NX") && strings.has(key)) return null
			strings.set(key, value)
			return "OK"
		},
	} as unknown as RedisClient
}

const NUMBER = "RR123456789PH"
const HASH = "hash-of-number"

let integrationLog: { record: jest.Mock }
let now: number

beforeEach(() => {
	integrationLog = { record: jest.fn().mockResolvedValue(undefined) }
	now = Date.UTC(2026, 11, 1, 8)
	jest.spyOn(Date, "now").mockImplementation(() => now)
})

afterEach(() => jest.restoreAllMocks())

function settings(overrides: Partial<TrackingConnectorSettings> = {}): TrackingConnectorSettings {
	return {
		activeConnector: "mock",
		timeoutMs: 20,
		credentialsRef: null,
		breakerWaitSeconds: 60,
		cacheSeconds: 0,
		...overrides,
	}
}

function gatewayWith(
	sources: TrackingSource[],
	options: {
		settings?: Partial<TrackingConnectorSettings>
		breaker?: TrackingCircuitBreaker
		redis?: RedisClient
	} = {}
) {
	const redis = options.redis ?? null
	const settingsService = { get: jest.fn().mockResolvedValue(settings(options.settings)) }
	const gateway = new TrackingLookupGateway(
		new TrackingConnectorRegistry(sources),
		settingsService as unknown as TrackingConnectorSettingsService,
		options.breaker ?? new TrackingCircuitBreaker(redis),
		new TrackingResultCache(redis),
		integrationLog as unknown as IntegrationLogService
	)
	return { gateway, settingsService }
}

function failingSource(code = "mock"): TrackingSource & { lookup: jest.Mock } {
	return { code, lookup: jest.fn().mockRejectedValue(new Error("connection reset")) }
}

function loggedOutcomes(): string[] {
	return integrationLog.record.mock.calls.map(([entry]) => entry.outcome)
}

describe("TrackingLookupGateway (TRK-3)", () => {
	describe("AC1: five consecutive failures open the breaker", () => {
		it("answers unavailable at once without calling the source", async () => {
			const source = failingSource()
			const breaker = new TrackingCircuitBreaker(null)
			const { gateway } = gatewayWith([source], { breaker })

			for (let i = 0; i < FAILURE_THRESHOLD; i += 1) {
				expect((await gateway.lookup(NUMBER, HASH)).result).toEqual({ outcome: "unavailable" })
			}
			const callsBefore = source.lookup.mock.calls.length

			expect((await gateway.lookup(NUMBER, HASH)).result).toEqual({ outcome: "unavailable" })
			expect(source.lookup).toHaveBeenCalledTimes(callsBefore)
			expect((await breaker.snapshot("mock", 60_000)).state).toBe("open")
			expect(loggedOutcomes()).toContain("breaker_opened")
		})

		it("counts timeouts and errors together", async () => {
			const source = failingSource()
			source.lookup
				.mockImplementationOnce(() => new Promise(() => undefined))
				.mockImplementationOnce(() => new Promise(() => undefined))
			const breaker = new TrackingCircuitBreaker(null)
			const { gateway } = gatewayWith([source], { breaker })

			for (let i = 0; i < FAILURE_THRESHOLD; i += 1) await gateway.lookup(NUMBER, HASH)

			expect((await breaker.snapshot("mock", 60_000)).state).toBe("open")
		})

		it("resets the count after a success, so failures must be consecutive", async () => {
			const source = failingSource()
			const breaker = new TrackingCircuitBreaker(null)
			const { gateway } = gatewayWith([source], { breaker })

			for (let i = 0; i < FAILURE_THRESHOLD - 1; i += 1) await gateway.lookup(NUMBER, HASH)
			source.lookup.mockResolvedValueOnce(null)
			await gateway.lookup(NUMBER, HASH)
			await gateway.lookup(NUMBER, HASH)

			expect(await breaker.snapshot("mock", 60_000)).toEqual(
				expect.objectContaining({ state: "closed", consecutiveFailures: 1 })
			)
		})
	})

	describe("AC2: recovery after the wait period", () => {
		async function openBreaker(gateway: TrackingLookupGateway) {
			for (let i = 0; i < FAILURE_THRESHOLD; i += 1) await gateway.lookup(NUMBER, HASH)
		}

		it("lets a trial lookup through, resumes normal lookups and logs the recovery", async () => {
			const source = failingSource()
			const breaker = new TrackingCircuitBreaker(null)
			const { gateway } = gatewayWith([source], { breaker })
			await openBreaker(gateway)

			now += 61_000
			source.lookup.mockImplementation(new MockTrackingSource().lookup)
			const trial = await gateway.lookup(NUMBER, HASH)

			expect(trial.result).toEqual(expect.objectContaining({ outcome: "found" }))
			expect((await breaker.snapshot("mock", 60_000)).state).toBe("closed")
			expect(loggedOutcomes()).toContain("breaker_recovered")
			expect((await gateway.lookup(NUMBER, HASH)).result.outcome).toBe("found")
		})

		it("keeps the breaker open until the wait period passes", async () => {
			const source = failingSource()
			const { gateway } = gatewayWith([source])
			await openBreaker(gateway)
			const calls = source.lookup.mock.calls.length

			now += 30_000
			await gateway.lookup(NUMBER, HASH)

			expect(source.lookup).toHaveBeenCalledTimes(calls)
		})

		it("reopens for another wait period when the trial fails", async () => {
			const source = failingSource()
			const breaker = new TrackingCircuitBreaker(null)
			const { gateway } = gatewayWith([source], { breaker })
			await openBreaker(gateway)

			now += 61_000
			await gateway.lookup(NUMBER, HASH)

			const snapshot = await breaker.snapshot("mock", 60_000)
			expect(snapshot.state).toBe("open")
			expect(snapshot.openedAt?.getTime()).toBe(now)
		})

		it("sends only one trial at a time", async () => {
			const breaker = new TrackingCircuitBreaker(null)
			for (let i = 0; i < FAILURE_THRESHOLD; i += 1) await breaker.recordFailure("mock", "closed")
			now += 61_000

			const admissions = await Promise.all([
				breaker.admit("mock", 60_000, 5_000),
				breaker.admit("mock", 60_000, 5_000),
			])

			expect(admissions.sort()).toEqual(["open", "trial"])
		})
	})

	it("shares breaker state through Redis, so every replica agrees", async () => {
		const redis = fakeRedis()
		const replicaA = new TrackingCircuitBreaker(redis)
		const replicaB = new TrackingCircuitBreaker(redis)

		for (let i = 0; i < FAILURE_THRESHOLD; i += 1) await replicaA.recordFailure("mock", "closed")

		expect(await replicaB.admit("mock", 60_000, 5_000)).toBe("open")
	})

	describe("timeout and retry", () => {
		it("retries a connector error once", async () => {
			const source = failingSource()
			source.lookup.mockRejectedValueOnce(new Error("reset")).mockResolvedValueOnce(null)
			const { gateway } = gatewayWith([source])

			expect((await gateway.lookup(NUMBER, HASH)).result).toEqual({ outcome: "not_found" })
			expect(source.lookup).toHaveBeenCalledTimes(2)
		})

		it("does not retry a timeout, so a slow source still fails fast", async () => {
			const source = failingSource()
			source.lookup.mockImplementation(() => new Promise(() => undefined))
			const { gateway } = gatewayWith([source])

			await gateway.lookup(NUMBER, HASH)

			expect(source.lookup).toHaveBeenCalledTimes(1)
			expect(loggedOutcomes()).toEqual(["timeout"])
		})

		it("uses the timeout from the settings", async () => {
			const slow: TrackingSource = {
				code: "mock",
				lookup: () => new Promise(resolve => setTimeout(() => resolve(null), 40)),
			}

			const fast = gatewayWith([slow], { settings: { timeoutMs: 10 } })
			const patient = gatewayWith([slow], { settings: { timeoutMs: 200 } })

			expect((await fast.gateway.lookup(NUMBER, HASH)).result.outcome).toBe("unavailable")
			expect((await patient.gateway.lookup(NUMBER, HASH)).result.outcome).toBe("not_found")
		})
	})

	describe("AC4: settings apply without a deploy", () => {
		it("looks up through the active connector from the settings", async () => {
			const other: TrackingSource = { code: "other", lookup: jest.fn().mockResolvedValue(null) }
			const { gateway } = gatewayWith([new MockTrackingSource(), other], {
				settings: { activeConnector: "other" },
			})

			const lookup = await gateway.lookup(NUMBER, HASH)

			expect(lookup.connectorCode).toBe("other")
			expect(other.lookup).toHaveBeenCalled()
		})

		it("hands the connector the credentials reference, never a secret", async () => {
			const source = failingSource()
			source.lookup.mockResolvedValue(null)
			const { gateway } = gatewayWith([source], {
				settings: { credentialsRef: "TRACKING_PHLPOST_API_KEY" },
			})

			await gateway.lookup(NUMBER, HASH)

			expect(source.lookup).toHaveBeenCalledWith(NUMBER, expect.any(AbortSignal), {
				credentialsRef: "TRACKING_PHLPOST_API_KEY",
			})
		})
	})

	describe("short result cache", () => {
		it("answers a repeat lookup from the cache with the source's own timestamp", async () => {
			const source = new MockTrackingSource()
			const lookup = jest.spyOn(source, "lookup")
			const { gateway } = gatewayWith([source], {
				redis: fakeRedis(),
				settings: { cacheSeconds: 60 },
			})

			await gateway.lookup(NUMBER, HASH)
			const cached = await gateway.lookup(NUMBER, HASH)

			expect(lookup).toHaveBeenCalledTimes(1)
			expect(cached.result).toEqual(
				expect.objectContaining({
					outcome: "found",
					event: expect.objectContaining({ occurredAt: "18 Nov 2026, 2:32 PM" }),
				})
			)
		})

		it("never caches an unavailable answer", async () => {
			const source = failingSource()
			const { gateway } = gatewayWith([source], {
				redis: fakeRedis(),
				settings: { cacheSeconds: 60 },
			})

			await gateway.lookup(NUMBER, HASH)
			await gateway.lookup(NUMBER, HASH)

			expect(source.lookup).toHaveBeenCalledTimes(4)
		})

		it("skips the cache when the cache time is zero", async () => {
			const source = new MockTrackingSource()
			const lookup = jest.spyOn(source, "lookup")
			const { gateway } = gatewayWith([source], { redis: fakeRedis() })

			await gateway.lookup(NUMBER, HASH)
			await gateway.lookup(NUMBER, HASH)

			expect(lookup).toHaveBeenCalledTimes(2)
		})
	})

	it("writes each call to integration_log without the tracking number", async () => {
		const { gateway } = gatewayWith([new MockTrackingSource()])

		await gateway.lookup(NUMBER, HASH)

		expect(integrationLog.record).toHaveBeenCalledWith({
			connectorCode: "mock",
			direction: "outbound",
			endpoint: "lookup",
			outcome: "success",
			latencyMs: expect.any(Number),
			error: null,
		})
		expect(JSON.stringify(integrationLog.record.mock.calls)).not.toContain(NUMBER)
	})
})
