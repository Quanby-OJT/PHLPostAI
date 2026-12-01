import { Inject, Injectable, Logger } from "@nestjs/common"

import type { BreakerState } from "@repo/contracts"

import { REDIS_CLIENT, type RedisClient } from "@/common/redis/redis.provider"

/** AC1: the breaker opens after this many consecutive failed or timed-out lookups. */
export const FAILURE_THRESHOLD = 5

export type Admission = "closed" | "trial" | "open"

export interface BreakerSnapshot {
	state: BreakerState
	consecutiveFailures: number
	openedAt: Date | null
}

interface StoredBreaker {
	failures: number
	openedAt: number
}

/**
 * Circuit breaker per connector (Flow B, failure branch). State lives in Redis so
 * every replica agrees; without Redis, or while it is down, each process keeps its own.
 */
@Injectable()
export class TrackingCircuitBreaker {
	private readonly logger = new Logger(TrackingCircuitBreaker.name)
	private readonly local = new Map<string, StoredBreaker>()
	private readonly localTrials = new Map<string, number>()
	private reportedRedisDown = false

	constructor(@Inject(REDIS_CLIENT) private readonly redis: RedisClient) {}

	/** "trial" lets exactly one lookup through once the wait period has passed. */
	async admit(connector: string, waitMs: number, trialMs: number): Promise<Admission> {
		const { openedAt } = await this.read(connector)
		if (openedAt === 0) return "closed"
		if (Date.now() < openedAt + waitMs) return "open"
		return (await this.claimTrial(connector, trialMs)) ? "trial" : "open"
	}

	/** Returns true when this success closed an open breaker (the recovery). */
	async recordSuccess(connector: string): Promise<boolean> {
		const { openedAt, failures } = await this.read(connector)
		if (openedAt === 0 && failures === 0) return false
		await this.write(connector, { failures: 0, openedAt: 0 })
		return openedAt !== 0
	}

	/** Returns true when this failure opened (or reopened) the breaker. */
	async recordFailure(connector: string, admission: Admission): Promise<boolean> {
		const current = await this.read(connector)
		if (admission === "trial") {
			await this.write(connector, { failures: current.failures + 1, openedAt: Date.now() })
			await this.releaseTrial(connector)
			return true
		}
		const failures = current.failures + 1
		const opens = current.openedAt === 0 && failures >= FAILURE_THRESHOLD
		await this.write(connector, {
			failures,
			openedAt: opens ? Date.now() : current.openedAt,
		})
		return opens
	}

	async snapshot(connector: string, waitMs: number): Promise<BreakerSnapshot> {
		const { failures, openedAt } = await this.read(connector)
		const state: BreakerState =
			openedAt === 0 ? "closed" : Date.now() < openedAt + waitMs ? "open" : "half_open"
		return {
			state,
			consecutiveFailures: failures,
			openedAt: openedAt === 0 ? null : new Date(openedAt),
		}
	}

	private key(connector: string): string {
		return `tracking:breaker:${connector}`
	}

	private async read(connector: string): Promise<StoredBreaker> {
		if (this.redis) {
			try {
				const stored = await this.redis.hgetall(this.key(connector))
				this.reportedRedisDown = false
				return { failures: Number(stored.failures ?? 0), openedAt: Number(stored.openedAt ?? 0) }
			} catch (error) {
				this.redisDown(error)
			}
		}
		return this.local.get(connector) ?? { failures: 0, openedAt: 0 }
	}

	private async write(connector: string, value: StoredBreaker): Promise<void> {
		this.local.set(connector, value)
		if (value.failures === 0 && value.openedAt === 0) this.localTrials.delete(connector)
		if (!this.redis) return
		try {
			if (value.failures === 0 && value.openedAt === 0) {
				await this.redis.del(this.key(connector), `${this.key(connector)}:trial`)
			} else {
				await this.redis.hset(this.key(connector), {
					failures: String(value.failures),
					openedAt: String(value.openedAt),
				})
			}
		} catch (error) {
			this.redisDown(error)
		}
	}

	private async claimTrial(connector: string, trialMs: number): Promise<boolean> {
		if (this.redis) {
			try {
				const claimed = await this.redis.set(
					`${this.key(connector)}:trial`,
					"1",
					"PX",
					trialMs,
					"NX"
				)
				return claimed === "OK"
			} catch (error) {
				this.redisDown(error)
			}
		}
		const now = Date.now()
		if ((this.localTrials.get(connector) ?? 0) > now) return false
		this.localTrials.set(connector, now + trialMs)
		return true
	}

	private async releaseTrial(connector: string): Promise<void> {
		this.localTrials.delete(connector)
		if (!this.redis) return
		try {
			await this.redis.del(`${this.key(connector)}:trial`)
		} catch (error) {
			this.redisDown(error)
		}
	}

	private redisDown(error: unknown): void {
		if (this.reportedRedisDown) return
		this.reportedRedisDown = true
		this.logger.warn(
			`Breaker state unavailable in Redis, using this process only: ${error instanceof Error ? error.message : "unknown error"}`
		)
	}
}
