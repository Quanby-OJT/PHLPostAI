import { Inject, Injectable, Logger } from "@nestjs/common"

import type { CustomerLanguage } from "@repo/contracts"

import { StatusExplanationsRepository } from "./status-explanations.repository"
import { TrackingConnectorRegistry } from "./tracking-connector.registry"
import { TrackingLookupGateway } from "./tracking-lookup.gateway"
import {
	hashTrackingNumber,
	maskTrackingNumber,
	mentionsTracking,
	scanForTrackingNumber,
} from "./tracking-number"
import type { TrackingEvent } from "./tracking-source"
import { TRACKING_CONFIG, type TrackingConfig } from "./tracking.config"
import { foundReply, trackingReply, type ReplyExplanation } from "./tracking.replies"
import type { TrackingLookupRecord } from "./tracking.repository"

export interface TrackingAnswer {
	reply: string
	/** The screened question with the tracking number replaced, safe to store. */
	storedQuery: string
	/** Null when no lookup was made (no number, or a malformed one). */
	lookup: TrackingLookupRecord | null
	event?: TrackingEvent
}

/**
 * Flow B steps 1 to 3: extract the number, look it up through the gateway (timeout,
 * retry, circuit breaker, cache; TRK-3), word the reply.
 */
@Injectable()
export class TrackingService {
	private readonly logger = new Logger(TrackingService.name)

	constructor(
		registry: TrackingConnectorRegistry,
		@Inject(TRACKING_CONFIG) private readonly config: TrackingConfig,
		private readonly explanations: StatusExplanationsRepository,
		private readonly gateway: TrackingLookupGateway
	) {
		// Fails at startup when the environment names a connector that is not registered.
		registry.get(config.connectorCode)
	}

	/** Keyword check CNV-2 falls back on when the classifier model is unavailable. */
	isTrackingQuestion(text: string): boolean {
		return (
			scanForTrackingNumber(text, this.config.numberPattern).kind === "number" ||
			mentionsTracking(text, this.config.keywords)
		)
	}

	async answer(screenedQuery: string, language: CustomerLanguage = "en"): Promise<TrackingAnswer> {
		const scan = scanForTrackingNumber(screenedQuery, this.config.numberPattern)
		const storedQuery = maskTrackingNumber(screenedQuery, scan)

		if (scan.kind === "missing") {
			return { reply: trackingReply("missing", language), storedQuery, lookup: null }
		}
		if (scan.kind === "malformed") {
			return { reply: trackingReply("malformed", language), storedQuery, lookup: null }
		}

		const started = Date.now()
		const trackingNumberHash = hashTrackingNumber(scan.trackingNumber, this.config.hashSecret)
		const { connectorCode, result } = await this.gateway.lookup(
			scan.trackingNumber,
			trackingNumberHash
		)
		const lookup: TrackingLookupRecord = {
			connectorCode,
			trackingNumberHash,
			outcome: result.outcome,
			statusCode: result.outcome === "found" ? result.event.statusCode : null,
			latencyMs: Date.now() - started,
		}

		const reply =
			result.outcome === "found"
				? foundReply(result.event, {
						explanation: await this.explanationFor(result.event.statusCode, language),
						customs: this.config.customsStatusCodes.includes(result.event.statusCode.toUpperCase()),
						language,
					})
				: result.outcome === "not_found"
					? trackingReply("notFound", language)
					: trackingReply("unavailable", language)
		return {
			reply,
			storedQuery,
			lookup,
			...(result.outcome === "found" && { event: result.event }),
		}
	}

	/** Flow B step 4. A failed lookup of the wording still shows the official status. */
	private async explanationFor(
		statusCode: string,
		language: string
	): Promise<ReplyExplanation | null> {
		try {
			const row = await this.explanations.findActive(statusCode.toUpperCase(), language)
			return row ? { explanation: row.explanation, nextSteps: row.nextSteps } : null
		} catch (error) {
			this.logger.warn(
				`Status explanation lookup failed: ${error instanceof Error ? error.message : "unknown error"}`
			)
			return null
		}
	}
}
