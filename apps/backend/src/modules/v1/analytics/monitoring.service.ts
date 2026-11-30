import { Injectable } from "@nestjs/common"
import { sql } from "drizzle-orm"

import {
	MonitoringReportSchema,
	type MonitoringReport,
	type MonitoringRequest,
} from "@repo/contracts"

import { db } from "@/common/database/database.client"
import { env } from "@/config/env.config"
import { AssistantSettingsService } from "@/modules/v1/assistant/assistant-settings.service"

import { allowanceFlag, summarizeMonitoringRows } from "./monitoring.metrics"

type TurnRow = {
	conversation_id: string
	message_id: string | null
	category: string | null
	language: string | null
	answer_kind: string | null
	confidence: number | null
	retrieval_hit: boolean
	latency_ms: number | string | null
	blocked: boolean
	failed: boolean
	provider: string | null
	trace_id: string | null
}
type UsageRow = { provider: string | null; requests: number | string; tokens: number | string }
type CandidateRow = {
	message_id: string
	conversation_id: string
	category: string | null
	language: string | null
	flagged_at: Date | string
	note: string | null
}

async function readProviderAvailability(): Promise<
	Record<string, "up" | "down" | "unauthorized" | "unknown">
> {
	try {
		const response = await fetch(`${env.RAG_SERVICE_URL}/health`, {
			signal: AbortSignal.timeout(3000),
		})
		if (!response.ok) return {}
		const body = (await response.json()) as { providers?: Record<string, string> }
		return Object.fromEntries(
			Object.entries(body.providers ?? {}).map(([provider, status]) => [
				provider,
				status === "up" || status === "down" || status === "unauthorized" ? status : "unknown",
			])
		) as Record<string, "up" | "down" | "unauthorized" | "unknown">
	} catch {
		return {}
	}
}

async function readFailovers(provider: string, seconds: number): Promise<number | null> {
	if (!/^[a-zA-Z0-9_.-]+$/.test(provider)) return null
	try {
		const url = new URL("/api/v1/query", env.PROMETHEUS_URL)
		const query = `sum(increase(rag_provider_failovers_total{to_provider="${provider}"}[${Math.max(1, seconds)}s]))`
		url.searchParams.set("query", query)
		const response = await fetch(url, { signal: AbortSignal.timeout(3000) })
		if (!response.ok) return null
		const body = (await response.json()) as {
			status?: string
			data?: { result?: { value?: [number, string] }[] }
		}
		const value = body.data?.result?.[0]?.value?.[1]
		return body.status === "success" && value !== undefined && Number.isFinite(Number(value))
			? Math.max(0, Math.round(Number(value)))
			: null
	} catch {
		return null
	}
}

@Injectable()
export class MonitoringService {
	constructor(private readonly assistantSettings: AssistantSettingsService) {}

	async report(input: MonitoringRequest): Promise<MonitoringReport> {
		const [settings, assistant] = await Promise.all([
			this.assistantSettings.getMonitoringSettings(),
			this.assistantSettings.get(),
		])
		const startAt = `${input.from} 00:00:00` as const
		const endAt = `${input.to} 00:00:00` as const
		const turns = await db.execute(sql`
			SELECT e.conversation_id, m.id AS message_id, e.category, e.language,
				m.answer_kind, m.confidence,
				CASE WHEN jsonb_typeof(m.retrieved_chunks) = 'array'
					THEN jsonb_array_length(m.retrieved_chunks) > 0 ELSE false END AS retrieval_hit,
				(answer_event.payload->>'response_time_ms')::double precision AS latency_ms,
				(blocked_event.id IS NOT NULL) AS blocked,
				coalesce((e.payload->>'failed')::boolean, false) AS failed,
				m.provider, m.trace_id
			FROM interaction_events e
			LEFT JOIN messages m ON m.conversation_id = e.conversation_id AND m.role = 'assistant'
				AND m.turn_index = COALESCE((e.payload->>'turnIndex')::int, -1) + 1
			LEFT JOIN interaction_events answer_event ON answer_event.conversation_id = e.conversation_id
				AND answer_event.kind = 'answer_sent'
				AND (answer_event.payload->>'turnIndex')::int = (e.payload->>'turnIndex')::int
			LEFT JOIN interaction_events blocked_event ON blocked_event.conversation_id = e.conversation_id
				AND blocked_event.kind = 'answer_blocked'
				AND ((blocked_event.payload->>'turnIndex')::int = (e.payload->>'turnIndex')::int
					OR (blocked_event.payload->>'turnIndex' IS NULL AND blocked_event.occurred_at = e.occurred_at))
			WHERE e.kind = 'message_received'
				AND e.occurred_at >= (${startAt}::timestamp AT TIME ZONE 'Asia/Manila')
				AND e.occurred_at < ((${endAt}::timestamp + interval '1 day') AT TIME ZONE 'Asia/Manila')
		`)
		const rows = turns.rows as unknown as TurnRow[]
		const summary = summarizeMonitoringRows(rows, assistant.confidenceThreshold)
		const breakdown = input.groupBy
			? [
					...new Set(
						rows
							.map(row => (input.groupBy === "language" ? row.language : row.category))
							.filter((key): key is string => Boolean(key))
					),
				]
					.sort()
					.map(key => ({
						key,
						...summarizeMonitoringRows(
							rows.filter(
								row => (input.groupBy === "language" ? row.language : row.category) === key
							),
							assistant.confidenceThreshold
						),
					}))
			: []
		const [usageRows, candidateResult] = await Promise.all([
			db.execute(sql`
				SELECT provider, count(*)::int AS requests,
					coalesce(sum(output_tokens), 0)::bigint AS tokens
				FROM messages
				WHERE role = 'assistant' AND provider IS NOT NULL
					AND created_at >= (date_trunc('month', now() AT TIME ZONE 'Asia/Manila') AT TIME ZONE 'Asia/Manila')
				GROUP BY provider
			`),
			db.execute(sql`
				SELECT id AS message_id, conversation_id, inquiry_category AS category, language,
					flagged_inaccurate_at AS flagged_at, flag_note AS note
				FROM messages WHERE role = 'assistant' AND flagged_inaccurate_at IS NOT NULL
					AND flagged_inaccurate_at >= (${startAt}::timestamp AT TIME ZONE 'Asia/Manila')
					AND flagged_inaccurate_at < ((${endAt}::timestamp + interval '1 day') AT TIME ZONE 'Asia/Manila')
				ORDER BY flagged_inaccurate_at DESC
			`),
		])
		const usage = usageRows.rows as unknown as UsageRow[]
		const candidates = candidateResult.rows as unknown as CandidateRow[]
		const providersAvailable = await readProviderAvailability()
		const providerNames = [
			...new Set([
				...Object.keys(providersAvailable),
				...usage
					.map(row => row.provider)
					.filter((provider): provider is string => Boolean(provider)),
				...Object.keys(settings.monthlyUsageAllowance.requests),
				...Object.keys(settings.monthlyUsageAllowance.tokens),
			]),
		].sort()
		const parts = new Intl.DateTimeFormat("en", {
			timeZone: "Asia/Manila",
			year: "numeric",
			month: "2-digit",
		}).formatToParts(new Date())
		const year = Number(parts.find(part => part.type === "year")?.value)
		const month = Number(parts.find(part => part.type === "month")?.value)
		const elapsedSeconds = Math.max(
			1,
			Math.floor((Date.now() - (Date.UTC(year, month - 1, 1) - 8 * 60 * 60 * 1000)) / 1000)
		)
		const providers = await Promise.all(
			providerNames.map(async provider => {
				const use = usage.find(row => row.provider === provider)
				const requests = Number(use?.requests ?? 0)
				const tokens = Number(use?.tokens ?? 0)
				const requestAllowance = settings.monthlyUsageAllowance.requests[provider] ?? null
				const tokenAllowance = settings.monthlyUsageAllowance.tokens[provider] ?? null
				return {
					provider,
					available: providersAvailable[provider] ?? ("unknown" as const),
					failovers: await readFailovers(provider, elapsedSeconds),
					requests,
					tokens,
					requestAllowance,
					tokenAllowance,
					requestUsageRate: requestAllowance ? requests / requestAllowance : null,
					tokenUsageRate: tokenAllowance ? tokens / tokenAllowance : null,
					requestUsageFlag: allowanceFlag(requestAllowance ? requests / requestAllowance : null),
					tokenUsageFlag: allowanceFlag(tokenAllowance ? tokens / tokenAllowance : null),
				}
			})
		)
		const limits = settings.limits
		const examples = (predicate: (row: TurnRow) => boolean) =>
			[...new Set(rows.filter(predicate).map(row => row.conversation_id))].slice(0, 5)
		const needsAttention: MonitoringReport["needsAttention"] = []
		const addLimit = (
			metric: string,
			actual: number | null,
			limit: number | undefined,
			comparison: "min" | "max",
			conversationIds: string[]
		) => {
			if (
				actual === null ||
				limit === undefined ||
				(comparison === "min" ? actual >= limit : actual <= limit)
			)
				return
			needsAttention.push({ metric, actual, limit, comparison, conversationIds })
		}
		addLimit(
			"Confident answer rate",
			summary.confidentRate,
			limits.confidentMin,
			"min",
			examples(
				row => row.answer_kind === "uncertain" || row.answer_kind === "refusal" || !row.message_id
			)
		)
		addLimit(
			"Uncertain answer rate",
			summary.uncertainRate,
			limits.uncertainMax,
			"max",
			examples(row => row.answer_kind === "uncertain")
		)
		addLimit(
			"Blocked answer rate",
			summary.blockedRate,
			limits.blockedMax,
			"max",
			examples(row => row.blocked || row.answer_kind === "refusal")
		)
		addLimit(
			"Failed answer rate",
			summary.failedRate,
			limits.failedMax,
			"max",
			examples(row => !row.message_id && !row.blocked)
		)
		addLimit(
			"P95 response latency",
			summary.p95LatencyMs,
			limits.latencyP95MaxMs,
			"max",
			examples(row => Number(row.latency_ms) > (limits.latencyP95MaxMs ?? Infinity))
		)
		addLimit(
			"Retrieval hit rate",
			summary.retrievalHitRate,
			limits.retrievalHitMin,
			"min",
			examples(row => !row.retrieval_hit)
		)
		const traceViewerUrl = env.TRACE_VIEWER_URL ?? null
		const traceById = new Map<string, { conversationId: string; traceId: string; url: string }>()
		if (traceViewerUrl) {
			for (const row of rows) {
				if (row.trace_id && !traceById.has(row.trace_id)) {
					traceById.set(row.trace_id, {
						conversationId: row.conversation_id,
						traceId: row.trace_id,
						url: traceViewerUrl.replace(/\{traceId\}/g, encodeURIComponent(row.trace_id)),
					})
				}
			}
		}
		const answersForReview = rows
			.flatMap(row =>
				row.message_id
					? [
							{
								messageId: row.message_id,
								conversationId: row.conversation_id,
								category: row.category,
								language: row.language,
								confidence: row.confidence,
								answerKind: row.answer_kind as "answer" | "uncertain" | "refusal" | "tool" | null,
							},
						]
					: []
			)
			.slice(0, 100)
		return MonitoringReportSchema.parse({
			from: input.from,
			to: input.to,
			groupBy: input.groupBy ?? null,
			answers: { ...summary, inaccurateCount: candidates.length },
			breakdown,
			providers,
			limits,
			needsAttention,
			inaccurateCandidates: candidates.map(row => ({
				messageId: row.message_id,
				conversationId: row.conversation_id,
				category: row.category,
				language: row.language,
				flaggedAt: new Date(row.flagged_at).toISOString(),
				note: row.note,
			})),
			answersForReview,
			traceViewerUrl,
			traces: [...traceById.values()],
		})
	}
}
