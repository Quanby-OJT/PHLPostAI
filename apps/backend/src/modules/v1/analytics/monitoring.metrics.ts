export type MonitoringTurnSample = {
	message_id: string | null
	answer_kind: string | null
	confidence: number | null
	retrieval_hit: boolean
	latency_ms: number | string | null
	blocked: boolean
	failed?: boolean
}

export type AllowanceFlag = "normal" | "warning" | "limit" | null

function percentile(values: number[], fraction: number): number | null {
	if (!values.length) return null
	const sorted = [...values].sort((a, b) => a - b)
	return sorted[Math.max(0, Math.ceil(fraction * sorted.length) - 1)] ?? null
}

export function summarizeMonitoringRows(rows: MonitoringTurnSample[], confidenceThreshold: number) {
	const confident = rows.filter(
		row =>
			(row.answer_kind === "answer" || row.answer_kind === "tool") &&
			row.confidence !== null &&
			row.confidence >= confidenceThreshold
	).length
	const uncertain = rows.filter(row => row.answer_kind === "uncertain").length
	const blocked = rows.filter(row => row.blocked || row.answer_kind === "refusal").length
	const failed = rows.filter(row => row.failed || (!row.message_id && !row.blocked)).length
	const latency = rows
		.filter(row => row.latency_ms !== null)
		.map(row => Number(row.latency_ms))
		.filter(value => Number.isFinite(value) && value >= 0)
	const hits = rows.filter(row => row.retrieval_hit).length
	const rate = (count: number) => (rows.length ? count / rows.length : null)
	return {
		total: rows.length,
		confidentRate: rate(confident),
		uncertainRate: rate(uncertain),
		blockedRate: rate(blocked),
		failedRate: rate(failed),
		medianLatencyMs: percentile(latency, 0.5),
		p95LatencyMs: percentile(latency, 0.95),
		retrievalHitRate: rate(hits),
	}
}

/** Visibility only; this status is never consulted by chat request handling. */
export function allowanceFlag(usageRate: number | null): AllowanceFlag {
	if (usageRate === null) return null
	if (usageRate >= 1) return "limit"
	if (usageRate >= 0.8) return "warning"
	return "normal"
}
