import { Injectable } from "@nestjs/common"

import type {
	ConnectorHealth,
	TrackingConnectorSettings,
	TrackingConnectorsOverview,
} from "@repo/contracts"

import { TrackingCircuitBreaker } from "./tracking-circuit-breaker"
import { TrackingConnectorSettingsService } from "./tracking-connector-settings.service"
import { TrackingConnectorRegistry } from "./tracking-connector.registry"
import { TrackingConnectorsRepository } from "./tracking-connectors.repository"

/** The connectors screen covers the last day of calls. */
export const HEALTH_WINDOW_HOURS = 24

/** TRK-3 connectors screen: health per registered connector and the active settings. */
@Injectable()
export class TrackingConnectorsService {
	constructor(
		private readonly registry: TrackingConnectorRegistry,
		private readonly settings: TrackingConnectorSettingsService,
		private readonly breaker: TrackingCircuitBreaker,
		private readonly repository: TrackingConnectorsRepository
	) {}

	async overview(): Promise<TrackingConnectorsOverview> {
		const settings = await this.settings.get()
		const codes = this.registry.codes()
		const since = new Date(Date.now() - HEALTH_WINDOW_HOURS * 3600 * 1000)
		const [stats, errors] = await Promise.all([
			this.repository.callStats(codes, since),
			this.repository.lastErrors(codes),
		])
		const connectors: ConnectorHealth[] = await Promise.all(
			codes.map(async code => {
				const breaker = await this.breaker.snapshot(code, settings.breakerWaitSeconds * 1000)
				const stat = stats.find(row => row.connectorCode === code)
				const lastError = errors.find(row => row.connectorCode === code)
				return {
					code,
					active: code === settings.activeConnector,
					breaker: breaker.state,
					consecutiveFailures: breaker.consecutiveFailures,
					openedAt: breaker.openedAt,
					calls: stat?.calls ?? 0,
					successRate: stat && stat.calls > 0 ? stat.successes / stat.calls : null,
					medianLatencyMs: stat?.medianLatencyMs ?? null,
					p95LatencyMs: stat?.p95LatencyMs ?? null,
					lastError: lastError ? { message: lastError.message, at: lastError.at } : null,
				}
			})
		)
		return { windowHours: HEALTH_WINDOW_HOURS, settings, connectors }
	}

	update(
		input: TrackingConnectorSettings,
		actor: { userId: string }
	): Promise<TrackingConnectorSettings> {
		return this.settings.update(input, actor)
	}
}
