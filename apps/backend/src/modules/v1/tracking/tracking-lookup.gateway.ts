import { Injectable, Logger } from "@nestjs/common"

import type { TrackingConnectorSettings } from "@repo/contracts"
import type { IntegrationOutcome } from "@repo/db/schema"

import { IntegrationLogService } from "@/common/integration-log/integration-log.service"

import { TrackingCircuitBreaker, type Admission } from "./tracking-circuit-breaker"
import { TrackingConnectorSettingsService } from "./tracking-connector-settings.service"
import { TrackingConnectorRegistry } from "./tracking-connector.registry"
import { TrackingResultCache } from "./tracking-result-cache"
import type { TrackingEvent, TrackingSource } from "./tracking-source"

export type LookupResult =
	| { outcome: "found"; event: TrackingEvent }
	| { outcome: "not_found" }
	| { outcome: "unavailable" }

export interface GatewayLookup {
	connectorCode: string
	result: LookupResult
}

/** A connector error is retried once; a timeout is not, so a slow source still fails fast. */
const MAX_ATTEMPTS = 2

type Attempt =
	| { outcome: "found"; event: TrackingEvent }
	| { outcome: "not_found" }
	| { outcome: "error" | "timeout"; error: string }

/**
 * Flow B, failure branch (TRK-3): cache, circuit breaker, timeout and retry around the
 * active TrackingSource. Every call to the source and every breaker change is written
 * to `integration_log`.
 */
@Injectable()
export class TrackingLookupGateway {
	private readonly logger = new Logger(TrackingLookupGateway.name)

	constructor(
		private readonly registry: TrackingConnectorRegistry,
		private readonly settingsService: TrackingConnectorSettingsService,
		private readonly breaker: TrackingCircuitBreaker,
		private readonly cache: TrackingResultCache,
		private readonly integrationLog: IntegrationLogService
	) {}

	async lookup(trackingNumber: string, numberHash: string): Promise<GatewayLookup> {
		const settings = await this.settingsService.get()
		const connectorCode = settings.activeConnector

		if (settings.cacheSeconds > 0) {
			const cached = await this.cache.get(connectorCode, numberHash)
			if (cached) return { connectorCode, result: cached }
		}

		const admission = await this.breaker.admit(
			connectorCode,
			settings.breakerWaitSeconds * 1000,
			settings.timeoutMs * MAX_ATTEMPTS + 1000
		)
		if (admission === "open") return { connectorCode, result: { outcome: "unavailable" } }

		const attempt = await this.callSource(
			this.registry.get(connectorCode),
			trackingNumber,
			settings,
			admission === "trial" ? 1 : MAX_ATTEMPTS
		)

		if ("error" in attempt) {
			await this.onFailure(connectorCode, admission, attempt.error)
			return { connectorCode, result: { outcome: "unavailable" } }
		}

		await this.onSuccess(connectorCode, admission)
		await this.cache.set(connectorCode, numberHash, attempt, settings.cacheSeconds)
		return { connectorCode, result: attempt }
	}

	private async callSource(
		source: TrackingSource,
		trackingNumber: string,
		settings: TrackingConnectorSettings,
		maxAttempts: number
	): Promise<Attempt> {
		let attempt: Attempt = { outcome: "error", error: "No attempt was made" }
		for (let tries = 1; tries <= maxAttempts; tries += 1) {
			const started = Date.now()
			attempt = await this.callOnce(source, trackingNumber, settings)
			await this.log(source.code, attempt, Date.now() - started)
			if (attempt.outcome !== "error") break
		}
		return attempt
	}

	private async callOnce(
		source: TrackingSource,
		trackingNumber: string,
		settings: TrackingConnectorSettings
	): Promise<Attempt> {
		const controller = new AbortController()
		let timer: NodeJS.Timeout | undefined
		const timedOut = new Promise<"timeout">(resolve => {
			timer = setTimeout(() => resolve("timeout"), settings.timeoutMs)
		})
		try {
			const event = await Promise.race([
				source.lookup(trackingNumber, controller.signal, {
					credentialsRef: settings.credentialsRef,
				}),
				timedOut,
			])
			if (event === "timeout") {
				controller.abort()
				return { outcome: "timeout", error: `No answer within ${settings.timeoutMs}ms` }
			}
			return event ? { outcome: "found", event } : { outcome: "not_found" }
		} catch (error) {
			return { outcome: "error", error: error instanceof Error ? error.message : "Unknown error" }
		} finally {
			clearTimeout(timer)
		}
	}

	private async onSuccess(connectorCode: string, admission: Admission): Promise<void> {
		if (!(await this.breaker.recordSuccess(connectorCode, admission))) return
		this.logger.log(`Tracking connector "${connectorCode}" recovered; lookups resumed`)
		await this.integrationLog.record({
			connectorCode,
			direction: "internal",
			endpoint: "circuit-breaker",
			outcome: "breaker_recovered",
			latencyMs: 0,
		})
	}

	private async onFailure(
		connectorCode: string,
		admission: Admission,
		error: string
	): Promise<void> {
		if (!(await this.breaker.recordFailure(connectorCode, admission))) return
		this.logger.warn(`Tracking connector "${connectorCode}" is unavailable; breaker opened`)
		await this.integrationLog.record({
			connectorCode,
			direction: "internal",
			endpoint: "circuit-breaker",
			outcome: "breaker_opened",
			latencyMs: 0,
			error,
		})
	}

	private async log(connectorCode: string, attempt: Attempt, latencyMs: number): Promise<void> {
		const outcome: IntegrationOutcome = attempt.outcome === "found" ? "success" : attempt.outcome
		await this.integrationLog.record({
			connectorCode,
			direction: "outbound",
			endpoint: "lookup",
			outcome,
			latencyMs,
			error: "error" in attempt ? attempt.error : null,
		})
	}
}
