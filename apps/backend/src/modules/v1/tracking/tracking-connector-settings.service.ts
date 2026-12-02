import { Inject, Injectable } from "@nestjs/common"
import { ORPCError } from "@orpc/server"

import type { TrackingConnectorSettings } from "@repo/contracts"

import { AssistantSettingsService } from "@/modules/v1/assistant/assistant-settings.service"

import { TrackingConnectorRegistry } from "./tracking-connector.registry"
import { TRACKING_CONFIG, type TrackingConfig } from "./tracking.config"

export const DEFAULT_BREAKER_WAIT_SECONDS = 60
export const DEFAULT_CACHE_SECONDS = 60

function isIntegerBetween(value: unknown, min: number, max: number): value is number {
	return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max
}

/** Same limits as TrackingConnectorSettingsSchema; checked here so a bad stored value is ignored. */
export function parseTrackingConnectorSettings(value: unknown): TrackingConnectorSettings | null {
	if (typeof value !== "object" || value === null || Array.isArray(value)) return null
	const { activeConnector, timeoutMs, breakerWaitSeconds, cacheSeconds } = value as Record<
		string,
		unknown
	>
	const credentialsRef = (value as Record<string, unknown>).credentialsRef ?? null
	if (typeof activeConnector !== "string" || !/^[a-z0-9][a-z0-9-]{1,39}$/.test(activeConnector)) {
		return null
	}
	if (credentialsRef !== null) {
		if (typeof credentialsRef !== "string" || !/^[A-Z][A-Z0-9_]{2,63}$/.test(credentialsRef)) {
			return null
		}
	}
	if (
		!isIntegerBetween(timeoutMs, 500, 30000) ||
		!isIntegerBetween(breakerWaitSeconds, 10, 3600) ||
		!isIntegerBetween(cacheSeconds, 0, 300)
	) {
		return null
	}
	return {
		activeConnector,
		timeoutMs,
		credentialsRef: typeof credentialsRef === "string" ? credentialsRef : null,
		breakerWaitSeconds,
		cacheSeconds,
	}
}

/**
 * TRK-3 settings in `assistant_settings.tracking_connector`, read on every lookup so a
 * change applies without a deploy. Until an administrator saves them, the environment
 * values from TRK-1 apply. A stored connector that is no longer registered falls back too.
 */
@Injectable()
export class TrackingConnectorSettingsService {
	constructor(
		private readonly settings: AssistantSettingsService,
		private readonly registry: TrackingConnectorRegistry,
		@Inject(TRACKING_CONFIG) private readonly config: TrackingConfig
	) {}

	defaults(): TrackingConnectorSettings {
		return {
			activeConnector: this.config.connectorCode,
			timeoutMs: Math.min(30000, Math.max(500, this.config.timeoutMs)),
			credentialsRef: null,
			breakerWaitSeconds: DEFAULT_BREAKER_WAIT_SECONDS,
			cacheSeconds: DEFAULT_CACHE_SECONDS,
		}
	}

	async get(): Promise<TrackingConnectorSettings> {
		try {
			const parsed = parseTrackingConnectorSettings(await this.settings.getTrackingConnectorValue())
			if (parsed && this.registry.has(parsed.activeConnector)) return parsed
		} catch {
			// Settings that cannot be read must not stop lookups.
		}
		return this.defaults()
	}

	async update(
		input: TrackingConnectorSettings,
		actor: { userId: string }
	): Promise<TrackingConnectorSettings> {
		if (!this.registry.has(input.activeConnector)) {
			throw new ORPCError("BAD_REQUEST", {
				message: `Unknown tracking connector "${input.activeConnector}". Available: ${this.registry.codes().join(", ")}`,
			})
		}
		const before = await this.get()
		return this.settings.updateTrackingConnectorSettings(before, input, actor)
	}
}
