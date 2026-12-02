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
 * Atomic in Redis, so concurrent failures cannot overwrite each other's count.
 * KEYS: breaker hash, trial lock. ARGV: now (ms), threshold, "1" for a trial.
 * Returns { failures, openedAt, opened }.
 */
export const FAILURE_SCRIPT = `
local failures = redis.call('HINCRBY', KEYS[1], 'failures', 1)
local openedAt = tonumber(redis.call('HGET', KEYS[1], 'openedAt') or '0')
local opened = 0
if ARGV[3] == '1' or (openedAt == 0 and failures >= tonumber(ARGV[2])) then
  openedAt = tonumber(ARGV[1])
  redis.call('HSET', KEYS[1], 'openedAt', ARGV[1])
  opened = 1
end
if ARGV[3] == '1' then redis.call('DEL', KEYS[2]) end
return {failures, openedAt, opened}
`

/**
 * Only the trial closes an open breaker; a late success from a lookup admitted
 * before the breaker opened leaves it open. ARGV: "1" for a trial.
 * Returns { failures, openedAt, recovered }.
 */
export const SUCCESS_SCRIPT = `
local openedAt = tonumber(redis.call('HGET', KEYS[1], 'openedAt') or '0')
if openedAt > 0 and ARGV[1] ~= '1' then
  return {tonumber(redis.call('HGET', KEYS[1], 'failures') or '0'), openedAt, 0}
end
redis.call('DEL', KEYS[1], KEYS[2])
if openedAt > 0 then return {0, 0, 1} end
return {0, 0, 0}
`

/**
 * After an outage, merges what this process recorded with what Redis holds, keeping
 * the more cautious value of each, so a stale or empty Redis cannot close the breaker.
 * ARGV: local failures, local openedAt. Returns { failures, openedAt }.
 */
export const RECONCILE_SCRIPT = `
local failures = math.max(tonumber(redis.call('HGET', KEYS[1], 'failures') or '0'), tonumber(ARGV[1]))
local openedAt = math.max(tonumber(redis.call('HGET', KEYS[1], 'openedAt') or '0'), tonumber(ARGV[2]))
if failures > 0 or openedAt > 0 then
  redis.call('HSET', KEYS[1], 'failures', tostring(failures), 'openedAt', tostring(openedAt))
end
return {failures, openedAt}
`

/**
 * Circuit breaker per connector (Flow B, failure branch). State lives in Redis so
 * every replica agrees. Without Redis, or while it is down, this process keeps its own
 * copy and merges it back into Redis when Redis answers again.
 */
@Injectable()
export class TrackingCircuitBreaker {
	private readonly logger = new Logger(TrackingCircuitBreaker.name)
	private readonly local = new Map<string, StoredBreaker>()
	private readonly localTrials = new Map<string, number>()
	/** Connectors whose state changed here while Redis was unreachable. */
	private readonly unsynced = new Set<string>()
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
	async recordSuccess(connector: string, admission: Admission): Promise<boolean> {
		const trial = admission === "trial"
		const result = await this.withRedis(connector, redis =>
			redis.eval(
				SUCCESS_SCRIPT,
				2,
				this.key(connector),
				this.trialKey(connector),
				trial ? "1" : "0"
			)
		)
		if (result) return this.mirror(connector, result) === 1
		this.unsynced.add(connector)
		const current = this.localState(connector)
		if (current.openedAt > 0 && !trial) return false
		this.local.set(connector, { failures: 0, openedAt: 0 })
		this.localTrials.delete(connector)
		return current.openedAt > 0
	}

	/** Returns true when this failure opened (or reopened) the breaker. */
	async recordFailure(connector: string, admission: Admission): Promise<boolean> {
		const trial = admission === "trial"
		const now = Date.now()
		const result = await this.withRedis(connector, redis =>
			redis.eval(
				FAILURE_SCRIPT,
				2,
				this.key(connector),
				this.trialKey(connector),
				String(now),
				String(FAILURE_THRESHOLD),
				trial ? "1" : "0"
			)
		)
		if (result) return this.mirror(connector, result) === 1
		this.unsynced.add(connector)
		const current = this.localState(connector)
		const failures = current.failures + 1
		const opens = trial || (current.openedAt === 0 && failures >= FAILURE_THRESHOLD)
		this.local.set(connector, { failures, openedAt: opens ? now : current.openedAt })
		if (trial) this.localTrials.delete(connector)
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

	private trialKey(connector: string): string {
		return `tracking:breaker:${connector}:trial`
	}

	private localState(connector: string): StoredBreaker {
		return this.local.get(connector) ?? { failures: 0, openedAt: 0 }
	}

	/** Keeps the last Redis state here so an outage starts from it. Returns the script's flag. */
	private mirror(connector: string, result: unknown): number {
		const [failures, openedAt, flag] = (result as unknown[]).map(Number)
		this.local.set(connector, { failures: failures ?? 0, openedAt: openedAt ?? 0 })
		return flag ?? 0
	}

	private async read(connector: string): Promise<StoredBreaker> {
		const stored = await this.withRedis(connector, redis => redis.hgetall(this.key(connector)))
		if (stored) {
			const state = {
				failures: Number(stored.failures ?? 0),
				openedAt: Number(stored.openedAt ?? 0),
			}
			this.local.set(connector, state)
			return state
		}
		return this.localState(connector)
	}

	/**
	 * Runs one Redis operation, first merging any state recorded here during an outage.
	 * Returns undefined when there is no Redis or it fails, so the caller uses local state.
	 */
	private async withRedis<T>(
		connector: string,
		operation: (redis: NonNullable<RedisClient>) => Promise<T>
	): Promise<T | undefined> {
		if (!this.redis) return undefined
		try {
			if (this.unsynced.has(connector)) {
				const { failures, openedAt } = this.localState(connector)
				this.mirror(
					connector,
					await this.redis.eval(
						RECONCILE_SCRIPT,
						1,
						this.key(connector),
						String(failures),
						String(openedAt)
					)
				)
				this.unsynced.delete(connector)
			}
			const result = await operation(this.redis)
			this.reportedRedisDown = false
			return result
		} catch (error) {
			this.unsynced.add(connector)
			this.redisDown(error)
			return undefined
		}
	}

	private async claimTrial(connector: string, trialMs: number): Promise<boolean> {
		const claimed = await this.withRedis(connector, redis =>
			redis.set(this.trialKey(connector), "1", "PX", trialMs, "NX")
		)
		if (claimed !== undefined) return claimed === "OK"
		const now = Date.now()
		if ((this.localTrials.get(connector) ?? 0) > now) return false
		this.localTrials.set(connector, now + trialMs)
		return true
	}

	private redisDown(error: unknown): void {
		if (this.reportedRedisDown) return
		this.reportedRedisDown = true
		this.logger.warn(
			`Breaker state unavailable in Redis, using this process only: ${error instanceof Error ? error.message : "unknown error"}`
		)
	}
}
