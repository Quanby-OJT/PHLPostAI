import { Inject, Injectable } from "@nestjs/common"

import { REDIS_CLIENT, type RedisClient } from "@/common/redis/redis.provider"

import type { TrackingEvent } from "./tracking-source"

export type CachedResult = { outcome: "found"; event: TrackingEvent } | { outcome: "not_found" }

/**
 * Short-lived copy of a source answer, keyed by the number's hash (never the number).
 * The event keeps the source's own timestamp, so a cached reply still shows when the
 * source recorded the status. Unavailable results are never cached.
 */
@Injectable()
export class TrackingResultCache {
	constructor(@Inject(REDIS_CLIENT) private readonly redis: RedisClient) {}

	async get(connector: string, numberHash: string): Promise<CachedResult | null> {
		if (!this.redis) return null
		try {
			const value = await this.redis.get(this.key(connector, numberHash))
			return value ? (JSON.parse(value) as CachedResult) : null
		} catch {
			return null
		}
	}

	async set(
		connector: string,
		numberHash: string,
		result: CachedResult,
		seconds: number
	): Promise<void> {
		if (!this.redis || seconds <= 0) return
		try {
			await this.redis.set(this.key(connector, numberHash), JSON.stringify(result), "EX", seconds)
		} catch {
			// A cache that cannot be written only costs a fresh lookup next time.
		}
	}

	private key(connector: string, numberHash: string): string {
		return `tracking:result:${connector}:${numberHash}`
	}
}
