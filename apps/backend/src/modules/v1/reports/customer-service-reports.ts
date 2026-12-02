import { ORPCError } from "@orpc/server"
import { sql, type SQL } from "drizzle-orm"

import type { ReportDefinition } from "@repo/contracts"

import { db } from "@/common/database/database.client"

import type { ReportImpl } from "./report-definitions"

const PERIOD_FILTERS = [
	{ key: "dateFrom", label: "From", type: "date" as const },
	{ key: "dateTo", label: "To", type: "date" as const },
]

const CATEGORY_FILTER = {
	key: "category",
	label: "Inquiry category",
	type: "select" as const,
	options: ["tracking", "rates", "postal-id", "service-info", "scam", "complaint", "other"],
}

const PERFORMANCE_COLUMNS = [
	{ key: "measure", label: "Measure" },
	{ key: "category", label: "Category" },
	{ key: "value", label: "Value" },
	{ key: "unit", label: "Unit" },
	{ key: "definitionVersion", label: "Deflection definition version" },
	{ key: "numerator", label: "Numerator" },
	{ key: "denominator", label: "Denominator" },
]

function period(filters: Record<string, string>) {
	const from = filters["dateFrom"] || null
	const to = filters["dateTo"] || null
	const datePattern = /^\d{4}-\d{2}-\d{2}$/
	const isDate = (value: string) =>
		datePattern.test(value) &&
		Number.isFinite(Date.parse(`${value}T00:00:00.000Z`)) &&
		new Date(`${value}T00:00:00.000Z`).toISOString().slice(0, 10) === value
	if ((from && !isDate(from)) || (to && !isDate(to))) {
		throw new ORPCError("BAD_REQUEST", { message: "Report dates must use YYYY-MM-DD" })
	}
	if (from && to && from > to) {
		throw new ORPCError("BAD_REQUEST", { message: "dateFrom must be on or before dateTo" })
	}
	return { from, to }
}

function rangeWhere(from: string | null, to: string | null, alias = "e"): SQL {
	return sql`(
		${from}::date IS NULL OR ${sql.raw(`${alias}.occurred_at`)} >= (${from}::date::timestamp AT TIME ZONE 'Asia/Manila')
	) AND (
		${to}::date IS NULL OR ${sql.raw(`${alias}.occurred_at`)} < ((${to}::date + interval '1 day')::timestamp AT TIME ZONE 'Asia/Manila')
	)`
}

async function queryRows(query: SQL) {
	const result = await db.execute(query)
	return result.rows as Record<string, unknown>[]
}

function countValue(row: Record<string, unknown> | undefined, key: string): number {
	return Number(row?.[key] ?? 0)
}

function paged(rows: Record<string, unknown>[], page: number, pageSize: number) {
	return { rows: rows.slice((page - 1) * pageSize, page * pageSize), total: rows.length }
}

const performanceDefinition: ReportDefinition = {
	key: "customer-service-performance",
	title: "Customer-service performance",
	description:
		"Conversation volumes, inquiry categories, versioned deflection, escalations, response times, sentiment, and scam activity.",
	filters: PERIOD_FILTERS,
	columns: PERFORMANCE_COLUMNS,
}

export function createCustomerServicePerformanceReport(
	executeRows: typeof queryRows = queryRows
): ReportImpl {
	return {
		definition: performanceDefinition,
		async run(filters, page, pageSize) {
			const { from, to } = period(filters)
			const where = rangeWhere(from, to)
			const [
				volume,
				categoryRows,
				escalationRows,
				response,
				sentimentRows,
				scamRows,
				deflectionRows,
			] = await Promise.all([
				executeRows(sql`SELECT count(DISTINCT e.conversation_id)::int AS value
					FROM interaction_events e WHERE e.kind = 'conversation_started' AND ${where}`),
				executeRows(sql`SELECT COALESCE(e.category, 'other') AS category,
					count(DISTINCT e.conversation_id)::int AS value
					FROM interaction_events e WHERE e.kind = 'message_received' AND ${where}
					GROUP BY 1 ORDER BY 1`),
				executeRows(sql`SELECT count(DISTINCT e.conversation_id)::int AS numerator,
					(SELECT count(DISTINCT started.conversation_id)::int FROM interaction_events started
					 WHERE started.kind = 'conversation_started' AND ${rangeWhere(from, to, "started")}) AS denominator
					FROM interaction_events e WHERE e.kind = 'escalated' AND ${where}`),
				executeRows(sql`SELECT COALESCE(round(avg((e.payload->>'response_time_ms')::numeric)), 0)::int AS average_ms,
					COALESCE(percentile_cont(0.95) WITHIN GROUP (ORDER BY (e.payload->>'response_time_ms')::double precision), 0)::int AS p95_ms
					FROM interaction_events e WHERE e.kind = 'answer_sent'
					AND e.payload ? 'response_time_ms' AND ${where}`),
				executeRows(sql`SELECT count(*)::int AS value FROM interaction_events e
					WHERE e.kind = 'sentiment_labelled' AND ${where}`),
				executeRows(sql`SELECT e.kind AS category, count(*)::int AS value
					FROM interaction_events e WHERE e.kind IN ('scam_assessed', 'scam_reported') AND ${where}
					GROUP BY e.kind ORDER BY e.kind`),
				executeRows(sql`SELECT v.definition_version AS version,
					count(*) FILTER (WHERE v.is_denominator AND v.is_resolved_by_ai)::int AS numerator,
					count(*) FILTER (WHERE v.is_denominator)::int AS denominator
					FROM deflection_kpi_conversations v
					JOIN kpi_definitions d ON d.id = v.definition_id
					WHERE v.definition_code = 'deflection_rate'
					AND NOT (
						COALESCE((d.method->>'excludeEscalated')::boolean, true)
						AND EXISTS (
							SELECT 1 FROM interaction_events excluded
							WHERE excluded.conversation_id = v.conversation_id
							AND excluded.kind = 'escalated'
						)
					)
					AND NOT (
						COALESCE((d.method->>'excludeUncertainOrBlocked')::boolean, true)
						AND EXISTS (
							SELECT 1 FROM interaction_events excluded
							WHERE excluded.conversation_id = v.conversation_id
							AND excluded.kind IN ('answer_blocked', 'injection_refused')
						)
					)
					AND (${from}::date IS NULL OR v.started_at >= (${from}::date::timestamp AT TIME ZONE 'Asia/Manila'))
					AND (${to}::date IS NULL OR v.started_at < ((${to}::date + interval '1 day')::timestamp AT TIME ZONE 'Asia/Manila'))
					GROUP BY v.definition_id, v.definition_version ORDER BY v.definition_version`),
			])

			const rows: Record<string, unknown>[] = []
			const total = countValue(volume[0], "value")
			rows.push({
				measure: "Conversation volume",
				category: null,
				value: total,
				unit: "conversations",
				definitionVersion: null,
				numerator: null,
				denominator: null,
			})
			for (const row of categoryRows)
				rows.push({
					measure: "Inquiry category volume",
					category: row["category"],
					value: countValue(row, "value"),
					unit: "conversations",
					definitionVersion: null,
					numerator: null,
					denominator: null,
				})
			const escalation = escalationRows[0]
			const escalatedCount = countValue(escalation, "numerator")
			const escalationDenominator = countValue(escalation, "denominator")
			rows.push({
				measure: "Escalation rate",
				category: null,
				value: escalationDenominator ? escalatedCount / escalationDenominator : null,
				unit: "ratio",
				definitionVersion: null,
				numerator: escalatedCount,
				denominator: escalationDenominator,
			})
			const responseRow = response[0]
			rows.push({
				measure: "Average response time",
				category: null,
				value: countValue(responseRow, "average_ms"),
				unit: "ms",
				definitionVersion: null,
				numerator: null,
				denominator: null,
			})
			rows.push({
				measure: "95th percentile response time",
				category: null,
				value: countValue(responseRow, "p95_ms"),
				unit: "ms",
				definitionVersion: null,
				numerator: null,
				denominator: null,
			})
			rows.push({
				measure: "Sentiment labels",
				category: null,
				value: countValue(sentimentRows[0], "value"),
				unit: "labels",
				definitionVersion: null,
				numerator: null,
				denominator: null,
			})
			for (const [kind, measure] of [
				["scam_assessed", "Scam assessments"],
				["scam_reported", "Scam reports"],
			] as const) {
				const row = scamRows.find(item => item["category"] === kind)
				rows.push({
					measure,
					category: null,
					value: countValue(row, "value"),
					unit: "events",
					definitionVersion: null,
					numerator: null,
					denominator: null,
				})
			}
			for (const row of deflectionRows) {
				const numerator = countValue(row, "numerator")
				const denominator = countValue(row, "denominator")
				rows.push({
					measure: "Deflection rate",
					category: null,
					value: denominator ? numerator / denominator : null,
					unit: "ratio",
					definitionVersion: row["version"],
					numerator,
					denominator,
				})
			}
			return paged(rows, page, pageSize)
		},
	}
}

export const customerServicePerformanceReport = createCustomerServicePerformanceReport()

export const inquiryCategoriesReport: ReportImpl = {
	definition: {
		key: "inquiry-categories",
		title: "Inquiry categories",
		description: "Customer inquiry volumes by the category recorded on interaction events.",
		filters: [...PERIOD_FILTERS, CATEGORY_FILTER],
		columns: [
			{ key: "category", label: "Category" },
			{ key: "inquiries", label: "Inquiries" },
			{ key: "conversations", label: "Conversations" },
		],
	},
	async run(filters, page, pageSize) {
		const { from, to } = period(filters)
		const result = await queryRows(sql`SELECT COALESCE(e.category, 'other') AS category,
			count(*)::int AS inquiries, count(DISTINCT e.conversation_id)::int AS conversations
			FROM interaction_events e WHERE e.kind = 'message_received' AND ${rangeWhere(from, to)}
			AND (${filters["category"] ?? null}::text IS NULL OR e.category = ${filters["category"] ?? null})
			GROUP BY 1 ORDER BY inquiries DESC, category`)
		return paged(result, page, pageSize)
	},
}

export const escalationsReport: ReportImpl = {
	definition: {
		key: "escalations",
		title: "Escalations",
		description: "Escalation event volumes and distinct conversations by inquiry category.",
		filters: [...PERIOD_FILTERS, CATEGORY_FILTER],
		columns: [
			{ key: "category", label: "Category" },
			{ key: "escalations", label: "Escalations" },
			{ key: "conversations", label: "Conversations" },
		],
	},
	async run(filters, page, pageSize) {
		const { from, to } = period(filters)
		const result = await queryRows(sql`SELECT COALESCE(e.category, 'other') AS category,
			count(*)::int AS escalations, count(DISTINCT e.conversation_id)::int AS conversations
			FROM interaction_events e WHERE e.kind = 'escalated' AND ${rangeWhere(from, to)}
			AND (${filters["category"] ?? null}::text IS NULL OR e.category = ${filters["category"] ?? null})
			GROUP BY 1 ORDER BY escalations DESC, category`)
		return paged(result, page, pageSize)
	},
}

export const scamReportingReport: ReportImpl = {
	definition: {
		key: "scam-reporting",
		title: "Scam reporting",
		description: "Advisory scam assessment and customer scam-report event counts by category.",
		filters: PERIOD_FILTERS,
		columns: [
			{ key: "eventKind", label: "Event" },
			{ key: "category", label: "Inquiry category" },
			{ key: "count", label: "Count" },
		],
	},
	async run(filters, page, pageSize) {
		const { from, to } = period(filters)
		const result =
			await queryRows(sql`SELECT e.kind AS "eventKind", COALESCE(e.category, 'other') AS category,
			count(*)::int AS count FROM interaction_events e
			WHERE e.kind IN ('scam_assessed', 'scam_reported') AND ${rangeWhere(from, to)}
			GROUP BY e.kind, e.category ORDER BY e.kind, e.category`)
		return paged(result, page, pageSize)
	},
}

export const knowledgeGapsReport: ReportImpl = {
	definition: {
		key: "knowledge-gaps",
		title: "Knowledge gaps",
		description: "Open and in-progress knowledge gaps grouped from masked inquiry examples.",
		filters: [CATEGORY_FILTER],
		columns: [
			{ key: "label", label: "Knowledge gap" },
			{ key: "category", label: "Category" },
			{ key: "language", label: "Language" },
			{ key: "questionCount", label: "Questions" },
			{ key: "status", label: "Status" },
		],
	},
	async run(filters, page, pageSize) {
		const result = await queryRows(sql`SELECT label, category, language,
			question_count AS "questionCount", status FROM knowledge_gaps
			WHERE status IN ('open', 'in_progress')
			AND (${filters["category"] ?? null}::text IS NULL OR category = ${filters["category"] ?? null})
			ORDER BY question_count DESC, label`)
		return paged(result, page, pageSize)
	},
}

export const customerServiceReports: ReportImpl[] = [
	customerServicePerformanceReport,
	inquiryCategoriesReport,
	escalationsReport,
	scamReportingReport,
	knowledgeGapsReport,
]
