import type { RedisClient } from "@/common/redis/redis.provider"

import { FAILURE_THRESHOLD, TrackingCircuitBreaker } from "./tracking-circuit-breaker"

jest.mock("@/config/env.config", () => ({ env: {} }))

describe("TrackingCircuitBreaker (TRK-3)", () => {
	it("keeps working in this process when Redis stops answering", async () => {
		const down = new Error("Redis is down")
		const redis = {
			hgetall: jest.fn().mockRejectedValue(down),
			hset: jest.fn().mockRejectedValue(down),
			del: jest.fn().mockRejectedValue(down),
			set: jest.fn().mockRejectedValue(down),
		} as unknown as RedisClient
		const breaker = new TrackingCircuitBreaker(redis)

		for (let i = 0; i < FAILURE_THRESHOLD; i += 1) await breaker.recordFailure("mock", "closed")

		expect(await breaker.admit("mock", 60_000, 5_000)).toBe("open")
	})

	it("reports half open once the wait period has passed", async () => {
		const breaker = new TrackingCircuitBreaker(null)
		for (let i = 0; i < FAILURE_THRESHOLD; i += 1) await breaker.recordFailure("mock", "closed")

		expect((await breaker.snapshot("mock", 0)).state).toBe("half_open")
	})

	it("reports a recovery only when an open breaker closes", async () => {
		const breaker = new TrackingCircuitBreaker(null)
		await breaker.recordFailure("mock", "closed")

		expect(await breaker.recordSuccess("mock")).toBe(false)
		for (let i = 0; i < FAILURE_THRESHOLD; i += 1) await breaker.recordFailure("mock", "closed")
		expect(await breaker.recordSuccess("mock")).toBe(true)
	})
})
