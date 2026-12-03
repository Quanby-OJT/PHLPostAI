import { Injectable } from "@nestjs/common"

import type { InteractionEventKind } from "@repo/contracts"
import { interactionEvents } from "@repo/db/schema"

import { db } from "@/common/database/database.client"

import { scamEventPayloadSchemas, type ScamEventPayload } from "./scam-event-metadata"

type EventWriter = Pick<typeof db, "insert">

export interface RecordInteractionEventInput {
	conversationId: string
	kind: InteractionEventKind
	category: string
	language: string
	channelCode: string
	payload?: InteractionEventPayload | ScamEventPayload | null
}

/** Non-text metadata allowed in analytics event payloads (ANL-3). */
export interface InteractionEventPayload {
	eligible?: boolean
	failed?: boolean
	turnIndex?: number
	answerKind?: "answer" | "uncertain" | "refusal" | "tool"
	outcome?: "resolved_by_ai" | "unresolved"
	lastEligibleTurn?: number | null
	sessionFingerprint?: string
	testSession?: boolean
	response_time_ms?: number
	sentiment?: "positive" | "neutral" | "negative"
}

/** Sole writer for `interaction_events`; payloads are restricted to validated non-text metadata. */
@Injectable()
export class EventService {
	async record(input: RecordInteractionEventInput, writer: EventWriter = db): Promise<void> {
		if (
			input.language !== "unsupported" &&
			!/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/.test(input.language)
		) {
			throw new Error("Interaction event language must be a language code")
		}
		if (!/^[a-z0-9][a-z0-9_-]{0,63}$/.test(input.channelCode)) {
			throw new Error("Interaction event channel must be a channel code")
		}
		if (input.category && !/^[a-z0-9][a-z0-9_-]{0,63}$/.test(input.category)) {
			throw new Error("Interaction event category must be a validated category code")
		}
		const { kind } = input
		const payload =
			kind === "scam_assessed" || kind === "scam_reported" || kind === "scam_report_reviewed"
				? scamEventPayloadSchemas[kind].parse(input.payload)
				: this.validatePayload(input.payload as InteractionEventPayload | null | undefined, kind)
		await writer.insert(interactionEvents).values({
			conversationId: input.conversationId,
			kind,
			category: input.category,
			language: input.language,
			channelCode: input.channelCode,
			payload: payload ? { ...payload } : null,
		})
	}

	private validatePayload(
		payload: InteractionEventPayload | null | undefined,
		kind: InteractionEventKind
	) {
		if (!payload) {
			if (kind === "sentiment_labelled") {
				throw new Error("Sentiment-labelled events require a validated sentiment")
			}
			return null
		}
		if (
			payload.response_time_ms !== undefined &&
			(!Number.isFinite(payload.response_time_ms) || payload.response_time_ms < 0)
		) {
			throw new Error("Interaction event response time must be a non-negative number")
		}
		const allowedPayloadKeys = new Set([
			"eligible",
			"failed",
			"turnIndex",
			"answerKind",
			"outcome",
			"lastEligibleTurn",
			"sessionFingerprint",
			"testSession",
			"response_time_ms",
			"sentiment",
		])
		if (Object.keys(payload).some(key => !allowedPayloadKeys.has(key))) {
			throw new Error("Interaction event payload contains unsupported metadata")
		}
		if (
			payload.sentiment !== undefined &&
			!["positive", "neutral", "negative"].includes(payload.sentiment)
		) {
			throw new Error("Interaction event sentiment is invalid")
		}
		if (payload.sentiment !== undefined && kind !== "sentiment_labelled") {
			throw new Error("Sentiment metadata is only valid on sentiment_labelled events")
		}
		if (kind === "sentiment_labelled" && !payload.sentiment) {
			throw new Error("Sentiment-labelled events require a validated sentiment")
		}
		if (
			payload.answerKind &&
			!["answer", "uncertain", "refusal", "tool"].includes(payload.answerKind)
		) {
			throw new Error("Interaction event answer kind is invalid")
		}
		if (payload.outcome && !["resolved_by_ai", "unresolved"].includes(payload.outcome)) {
			throw new Error("Interaction event outcome is invalid")
		}
		if (
			payload.turnIndex !== undefined &&
			(!Number.isInteger(payload.turnIndex) || payload.turnIndex < 0)
		) {
			throw new Error("Interaction event turn index must be a non-negative integer")
		}
		if (
			payload.lastEligibleTurn !== undefined &&
			payload.lastEligibleTurn !== null &&
			(!Number.isInteger(payload.lastEligibleTurn) || payload.lastEligibleTurn < 0)
		) {
			throw new Error("Interaction event eligible turn must be a non-negative integer")
		}
		if (
			payload.sessionFingerprint !== undefined &&
			!/^[a-f0-9]{32}$/.test(payload.sessionFingerprint)
		) {
			throw new Error("Interaction event session fingerprint must be a stable hex digest")
		}
		return payload
	}
}
