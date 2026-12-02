import type { RedisClient } from "@/common/redis/redis.provider"

import {
	FAILURE_SCRIPT,
	FAILURE_THRESHOLD,
	RECONCILE_SCRIPT,
	SUCCESS_SCRIPT,
	TrackingCircuitBreaker,
} from "./tracking-circuit-breaker"

jest.mock("@/config/env.config", () => ({ env: {} }))

/**
 * In-memory Redis that runs each breaker script as one step, as Redis does. The Lua
 * itself is checked against a real Redis; this checks how the breaker uses it.
 */
function fakeRedis() {
	const hashes = new Map<string, { failures: number; openedAt: number }>()
	const strings = new Map<string, string>()
	const state = { down: false }
	const guard = () => {
		if (state.down) throw new Error("Redis is down")
	}
	const read = (key: string) => hashes.get(key) ?? { failures: 0, openedAt: 0 }
	const client = {
		hgetall: async (key: string) => {
			guard()
			const value = hashes.get(key)
			return value ? { failures: String(value.failures), openedAt: String(value.openedAt) } : {}
		},
		set: async (key: string, value: string, ...args: unknown[]) => {
			guard()
			if (args.includes("NX") && strings.has(key)) return null
			strings.set(key, value)
			return "OK"
		},
		eval: async (script: string, _keyCount: number, key: string, ...args: string[]) => {
			guard()
			const current = read(key)
			if (script === FAILURE_SCRIPT) {
				const [trialKey, now, threshold, trial] = args
				const failures = current.failures + 1
				const opens = trial === "1" || (current.openedAt === 0 && failures >= Number(threshold))
				const openedAt = opens ? Number(now) : current.openedAt
				hashes.set(key, { failures, openedAt })
				if (trial === "1" && trialKey) strings.delete(trialKey)
				return [failures, openedAt, opens ? 1 : 0]
			}
			if (script === SUCCESS_SCRIPT) {
				const [trialKey, trial] = args
				if (current.openedAt > 0 && trial !== "1") {
					return [current.failures, current.openedAt, 0]
				}
				hashes.delete(key)
				if (trialKey) strings.delete(trialKey)
				return [0, 0, current.openedAt > 0 ? 1 : 0]
			}
			if (script === RECONCILE_SCRIPT) {
				const failures = Math.max(current.failures, Number(args[0]))
				const openedAt = Math.max(current.openedAt, Number(args[1]))
				if (failures > 0 || openedAt > 0) hashes.set(key, { failures, openedAt })
				return [failures, openedAt]
			}
			throw new Error("Unknown script")
		},
	}
	return { client: client as unknown as RedisClient, hashes, state }
}

async function failTimes(breaker: TrackingCircuitBreaker, times: number) {
	for (let i = 0; i < times; i += 1) await breaker.recordFailure("mock", "closed")
}

describe("TrackingCircuitBreaker (TRK-3)", () => {
	describe("concurrent failures", () => {
		it("opens after five failures that land at the same time in Redis", async () => {
			const redis = fakeRedis()
			const breaker = new TrackingCircuitBreaker(redis.client)

			const opened = await Promise.all(
				Array.from({ length: FAILURE_THRESHOLD }, () => breaker.recordFailure("mock", "closed"))
			)

			expect(opened.filter(Boolean)).toHaveLength(1)
			expect(await breaker.snapshot("mock", 60_000)).toEqual(
				expect.objectContaining({ state: "open", consecutiveFailures: FAILURE_THRESHOLD })
			)
		})

		it("opens after five failures that land at the same time without Redis", async () => {
			const breaker = new TrackingCircuitBreaker(null)

			await Promise.all(
				Array.from({ length: FAILURE_THRESHOLD }, () => breaker.recordFailure("mock", "closed"))
			)

			expect((await breaker.snapshot("mock", 60_000)).state).toBe("open")
		})
	})

	it("shares breaker state through Redis, so every replica agrees", async () => {
		const redis = fakeRedis()
		const replicaA = new TrackingCircuitBreaker(redis.client)
		const replicaB = new TrackingCircuitBreaker(redis.client)

		await failTimes(replicaA, FAILURE_THRESHOLD)

		expect(await replicaB.admit("mock", 60_000, 5_000)).toBe("open")
	})

	describe("Redis outage and recovery", () => {
		it("keeps working in this process while Redis is down", async () => {
			const redis = fakeRedis()
			redis.state.down = true
			const breaker = new TrackingCircuitBreaker(redis.client)

			await failTimes(breaker, FAILURE_THRESHOLD)

			expect(await breaker.admit("mock", 60_000, 5_000)).toBe("open")
		})

		it("does not let an empty Redis close a breaker opened during the outage", async () => {
			const redis = fakeRedis()
			const breaker = new TrackingCircuitBreaker(redis.client)
			redis.state.down = true
			await failTimes(breaker, FAILURE_THRESHOLD)

			redis.state.down = false

			expect(await breaker.admit("mock", 60_000, 5_000)).toBe("open")
			expect(redis.hashes.get("tracking:breaker:mock")).toEqual(
				expect.objectContaining({ failures: FAILURE_THRESHOLD })
			)
		})

		it("carries the failure count from the outage into Redis", async () => {
			const redis = fakeRedis()
			const breaker = new TrackingCircuitBreaker(redis.client)
			redis.state.down = true
			await failTimes(breaker, 3)

			redis.state.down = false
			await failTimes(breaker, 2)

			expect((await breaker.snapshot("mock", 60_000)).state).toBe("open")
		})

		it("keeps the state other replicas wrote to Redis during the outage", async () => {
			const redis = fakeRedis()
			const breaker = new TrackingCircuitBreaker(redis.client)
			redis.state.down = true
			await failTimes(breaker, 1)
			redis.hashes.set("tracking:breaker:mock", { failures: 5, openedAt: Date.now() })

			redis.state.down = false

			expect(await breaker.admit("mock", 60_000, 5_000)).toBe("open")
		})
	})

	it("reports half open once the wait period has passed", async () => {
		const breaker = new TrackingCircuitBreaker(null)
		await failTimes(breaker, FAILURE_THRESHOLD)

		expect((await breaker.snapshot("mock", 0)).state).toBe("half_open")
	})

	it.each([
		["with Redis", () => fakeRedis().client],
		["without Redis", () => null],
	])("closes an open breaker only on the trial %s", async (_label, makeRedis) => {
		const breaker = new TrackingCircuitBreaker(makeRedis())
		await failTimes(breaker, FAILURE_THRESHOLD)

		expect(await breaker.recordSuccess("mock", "closed")).toBe(false)
		expect((await breaker.snapshot("mock", 60_000)).state).toBe("open")
		expect(await breaker.recordSuccess("mock", "trial")).toBe(true)
		expect((await breaker.snapshot("mock", 60_000)).state).toBe("closed")
	})
})
