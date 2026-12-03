import { z } from "zod"

import { ScamRiskLevelSchema } from "../customer/customer.schema.js"
import { ScamFindingSchema } from "../scam-reports/scam-reports.schema.js"

/** Event kinds are a closed vocabulary; new kinds are added by later tickets. */
export const InteractionEventKindSchema = z.enum([
	"conversation_started",
	"conversation_context",
	"message_received",
	"answer_sent",
	"answer_classified",
	"answer_blocked",
	"tracking_lookup",
	"scam_assessed",
	"scam_reported",
	"scam_report_reviewed",
	"escalated",
	"escalation_missed",
	"conversation_closed",
	"feedback_given",
	"sentiment_labelled",
])

export const SCAM_INDICATOR_CODE_PATTERN = /^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/
export const SCAM_REPORTING_DOMAIN_PATTERN =
	/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/
export const ScamTrendIndicatorCodeSchema = z.string().max(60).regex(SCAM_INDICATOR_CODE_PATTERN)
export const ScamReportingDomainSchema = z
	.string()
	.max(253)
	.regex(SCAM_REPORTING_DOMAIN_PATTERN)
	.refine(domain => !/[0-9]{7}/.test(domain))

export const ScamTrendsFiltersSchema = z
	.object({ startDate: z.iso.date(), endDate: z.iso.date() })
	.refine(filters => filters.startDate <= filters.endDate, {
		message: "Start date must be on or before end date",
		path: ["endDate"],
	})

const trendCount = z.number().int().nonnegative()
export const ScamTrendsSchema = z.object({
	daily: z.array(z.object({ date: z.iso.date(), count: trendCount })),
	byRisk: z.array(z.object({ code: ScamRiskLevelSchema, count: trendCount })),
	byIndicator: z.array(z.object({ code: ScamTrendIndicatorCodeSchema, count: trendCount })),
	byFinding: z.array(z.object({ code: ScamFindingSchema, count: trendCount })),
	patterns: z.array(
		z.object({
			id: z.uuid(),
			title: z.string(),
			firstSeen: z.iso.datetime(),
			lastSeen: z.iso.datetime(),
			matchCount: trendCount,
		})
	),
	domains: z.array(z.object({ domain: ScamReportingDomainSchema, count: trendCount })),
})

export type ScamTrendsFilters = z.infer<typeof ScamTrendsFiltersSchema>
export type ScamTrends = z.infer<typeof ScamTrendsSchema>

export const ManagementSummaryPeriodSchema = z
	.object({ startDate: z.iso.date(), endDate: z.iso.date() })
	.refine(value => value.startDate <= value.endDate, {
		message: "startDate must be on or before endDate",
		path: ["endDate"],
	})

export const ManagementSummaryFiguresSchema = z.object({
	inquiries: z.number().int().nonnegative(),
	previousInquiries: z.number().int().nonnegative(),
	escalations: z.number().int().nonnegative(),
	previousEscalations: z.number().int().nonnegative(),
	escalationRate: z.number().min(0).max(1).nullable(),
	previousEscalationRate: z.number().min(0).max(1).nullable(),
	medianResponseTimeMs: z.number().nonnegative().nullable(),
	previousMedianResponseTimeMs: z.number().nonnegative().nullable(),
	p95ResponseTimeMs: z.number().nonnegative().nullable(),
	previousP95ResponseTimeMs: z.number().nonnegative().nullable(),
	byCategory: z.array(z.object({ code: z.string(), count: z.number().int().nonnegative() })),
	previousByCategory: z.array(
		z.object({ code: z.string(), count: z.number().int().nonnegative() })
	),
	sentiment: z.array(
		z.object({
			label: z.enum(["positive", "neutral", "negative"]),
			count: z.number().int().nonnegative(),
			share: z.number().min(0).max(1),
		})
	),
	previousSentiment: z.array(
		z.object({
			label: z.enum(["positive", "neutral", "negative"]),
			count: z.number().int().nonnegative(),
			share: z.number().min(0).max(1),
		})
	),
	deflection: z.object({
		version: z.number().int().positive(),
		numerator: z.number().int().nonnegative(),
		denominator: z.number().int().nonnegative(),
		rate: z.number().min(0).max(1).nullable(),
	}),
	previousDeflection: z.object({
		version: z.number().int().positive(),
		numerator: z.number().int().nonnegative(),
		denominator: z.number().int().nonnegative(),
		rate: z.number().min(0).max(1).nullable(),
	}),
})

export const ManagementSummaryGenerateRequestSchema = z.object({
	period: ManagementSummaryPeriodSchema,
})
export const ManagementSummaryApproveRequestSchema = z.object({
	id: z.uuid(),
	draft: z.string().trim().min(1).max(12000),
})
export const ManagementSummaryIdSchema = z.object({ id: z.uuid() })
export const ManagementSummaryNumberReferenceSchema = z.object({
	start: z.number().int().nonnegative(),
	end: z.number().int().positive(),
	text: z.string(),
	value: z.number(),
	matchedFigurePaths: z.array(z.string()),
	matchedFigures: z.array(z.object({ path: z.string(), value: z.number() })),
})
export const ManagementSummarySchema = z.object({
	id: z.uuid(),
	period: ManagementSummaryPeriodSchema,
	draft: z.string(),
	figures: ManagementSummaryFiguresSchema,
	status: z.enum(["draft", "approved", "discarded"]),
	approvedBy: z.string().nullable(),
	approvedByName: z.string().nullable(),
	createdAt: z.iso.datetime(),
	numberReferences: z.array(ManagementSummaryNumberReferenceSchema),
})
export const ManagementSummaryExportSchema = z.object({
	filename: z.string(),
	contentType: z.string(),
	contentBase64: z.string(),
})
export type ManagementSummaryPeriod = z.infer<typeof ManagementSummaryPeriodSchema>
export type ManagementSummaryFigures = z.infer<typeof ManagementSummaryFiguresSchema>
export type ManagementSummaryGenerateRequest = z.infer<
	typeof ManagementSummaryGenerateRequestSchema
>
export type ManagementSummaryApproveRequest = z.infer<typeof ManagementSummaryApproveRequestSchema>
export type ManagementSummary = z.infer<typeof ManagementSummarySchema>
export type ManagementSummaryExport = z.infer<typeof ManagementSummaryExportSchema>

/** Deterministic client/server number-to-figure check; each number needs a nearby metric label. */
export function findSummaryNumberReferences(draft: string, figures: ManagementSummaryFigures) {
	const values: Array<{ path: string; value: number }> = []
	const visit = (value: unknown, path: string) => {
		if (typeof value === "number" && Number.isFinite(value)) values.push({ path, value })
		else if (Array.isArray(value)) value.forEach((item, index) => visit(item, `${path}[${index}]`))
		else if (value && typeof value === "object")
			Object.entries(value).forEach(([key, child]) => visit(child, path ? `${path}.${key}` : key))
	}
	visit(figures, "")
	const labelsForPath = (path: string): string[] => {
		const withoutPrevious = path.replace(/^previous/, "")
		const normalizedPath = withoutPrevious
			? withoutPrevious[0]!.toLowerCase() + withoutPrevious.slice(1)
			: withoutPrevious
		const simpleLabels: Record<string, string[]> = {
			"inquiries": ["inquiries", "inquiry", "conversations", "conversation volume"],
			"escalations": ["escalations", "escalation", "escalation count"],
			"escalationRate": ["escalation rate", "escalations", "escalated"],
			"medianResponseTimeMs": ["median response time", "median time", "response time"],
			"p95ResponseTimeMs": ["p95 response time", "95th percentile response time", "response time"],
			"deflection.version": ["definition version", "kpi version", "version"],
			"deflection.numerator": [
				"deflection numerator",
				"resolved by ai",
				"ai-resolved inquiries",
				"ai resolved",
				"resolved",
			],
			"deflection.denominator": [
				"deflection denominator",
				"eligible inquiries",
				"eligible conversations",
				"eligible",
			],
			"deflection.rate": ["deflection rate", "deflection", "ai-resolved rate"],
		}
		if (simpleLabels[normalizedPath]) return simpleLabels[normalizedPath]!

		const categoryCount = /^(previous)?byCategory\[(\d+)\]\.count$/i.exec(path)
		if (categoryCount) {
			const collection = categoryCount[1] ? figures.previousByCategory : figures.byCategory
			const code = collection[Number(categoryCount[2])]?.code
			return code ? [code, `${code} inquiries`] : []
		}

		const sentimentValue = /^(previous)?sentiment\[(\d+)\]\.(count|share)$/i.exec(path)
		if (sentimentValue) {
			const collection = sentimentValue[1] ? figures.previousSentiment : figures.sentiment
			const label = collection[Number(sentimentValue[2])]?.label
			if (!label) return []
			return sentimentValue[3] === "share"
				? [`${label} sentiment share`, `${label} share`, `${label} sentiment`, label]
				: [`${label} sentiment`, `${label} responses`, label]
		}
		return []
	}
	const hasNearbyLabel = (path: string, start: number, end: number) => {
		const preceding = draft.slice(0, start)
		const sentenceStart = Math.max(
			preceding.lastIndexOf("."),
			preceding.lastIndexOf("!"),
			preceding.lastIndexOf("?"),
			preceding.lastIndexOf(";"),
			preceding.lastIndexOf("\n")
		)
		const following = draft.slice(end)
		const sentenceEnd = [".", "!", "?", ";", "\n"]
			.map(separator => {
				const index = following.indexOf(separator)
				return index < 0 ? following.length : index
			})
			.reduce((nearest, index) => Math.min(nearest, index), following.length)
		const context = draft.slice(
			Math.max(sentenceStart + 1, start - 48),
			Math.min(draft.length, end + sentenceEnd, end + 24)
		)
		return labelsForPath(path).some(label => context.toLowerCase().includes(label.toLowerCase()))
	}
	const isRatePath = (path: string) =>
		path.endsWith("Rate") || path.endsWith(".rate") || path.endsWith(".share")
	const isCloseEnough = (left: number, right: number) =>
		Math.abs(left - right) <= 1e-9 * Math.max(1, Math.abs(left), Math.abs(right))
	return [
		...draft.matchAll(
			/(?<![\w.])(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?(?:%|\s+percent(?:age)?\b|\s+per\s+cent\b)?/gi
		),
	].map(match => {
		const text = match[0]!
		const percent = /(?:%|\s+percent(?:age)?|\s+per\s+cent)$/i.test(text)
		const numberText = text.replace(/(?:%|\s+percent(?:age)?|\s+per\s+cent)$/i, "")
		const value = Number(numberText.replaceAll(",", ""))
		const start = match.index!
		const end = start + text.length
		const matchedFigures = values.filter(item => {
			if (!hasNearbyLabel(item.path, start, end)) return false
			if (percent) return isRatePath(item.path) && isCloseEnough(item.value * 100, value)
			return item.value === value
		})
		const matchedFigurePaths = matchedFigures.map(item => item.path)
		return { start, end: start + text.length, text, value, matchedFigurePaths, matchedFigures }
	})
}

/** Daily counts derived only from the append-only interaction_events table. */
export const AnalyticsOverviewSchema = z.object({
	date: z.string().date(),
	conversations: z.number().int().nonnegative(),
	answers: z.number().int().nonnegative(),
	trackingLookups: z.number().int().nonnegative(),
	escalations: z.number().int().nonnegative(),
})

export const DeflectionMethodSchema = z.object({
	eligibleCategories: z
		.array(z.string().min(1))
		.min(1)
		.default(["tracking", "rates", "postal-id", "service-info", "scam"]),
	includeAbandoned: z.boolean().default(false),
	duplicateWindowMinutes: z.number().int().min(0).max(10080).default(0),
	duplicateRule: z.literal("same_session_and_category").default("same_session_and_category"),
	excludeTestSessions: z.boolean().default(true),
	excludeEscalated: z.literal(true).default(true),
	excludeUncertainOrBlocked: z.literal(true).default(true),
	failedInteractions: z.literal("included_unresolved").default("included_unresolved"),
	reportingPeriod: z.literal("selected_calendar_days").default("selected_calendar_days"),
	periodTimezone: z.literal("Asia/Manila").default("Asia/Manila"),
})

export const KpiBaselineSchema = z
	.object({
		eligible: z.number().int().nonnegative(),
		resolved: z.number().int().nonnegative(),
	})
	.refine(
		value => value.resolved <= value.eligible,
		"Resolved baseline cannot exceed eligible volume"
	)

export const KpiDefinitionSchema = z.object({
	id: z.string().uuid(),
	code: z.string(),
	version: z.number().int().positive(),
	method: DeflectionMethodSchema,
	baseline: KpiBaselineSchema.nullable(),
	target: z.number().min(0).max(1),
	approvedBy: z.string(),
	effectiveFrom: z.string().datetime(),
})

export const KpiDefinitionListSchema = z.object({ definitions: z.array(KpiDefinitionSchema) })

export const SaveKpiDefinitionRequestSchema = z.object({
	method: DeflectionMethodSchema,
	baseline: KpiBaselineSchema.nullable().optional(),
	target: z.number().min(0).max(1).default(0.7),
	effectiveFrom: z.string().datetime().optional(),
})

export const DeflectionReportRequestSchema = z
	.object({
		from: z.string().date(),
		to: z.string().date(),
		version: z.coerce.number().int().positive().optional(),
	})
	.refine(value => value.from <= value.to, "Start date must not be after end date")

export const DeflectionReportSchema = z.object({
	definition: KpiDefinitionSchema,
	from: z.string().date(),
	to: z.string().date(),
	numerator: z.number().int().nonnegative(),
	denominator: z.number().int().nonnegative(),
	rate: z.number().min(0).max(1).nullable(),
	target: z.number().min(0).max(1),
	baselineRate: z.number().min(0).max(1).nullable(),
})

export const DeflectionDrilldownRowSchema = z.object({
	conversationId: z.string().uuid(),
	startedAt: z.string().datetime(),
	category: z.string().nullable(),
	resolvedByAi: z.boolean(),
})

export const DeflectionDrilldownSchema = z.object({
	definitionVersion: z.number().int().positive(),
	conversations: z.array(DeflectionDrilldownRowSchema),
})

export type InteractionEventKind = z.infer<typeof InteractionEventKindSchema>
export type AnalyticsOverview = z.infer<typeof AnalyticsOverviewSchema>
export type DeflectionMethod = z.infer<typeof DeflectionMethodSchema>
export type KpiBaseline = z.infer<typeof KpiBaselineSchema>
export type KpiDefinition = z.infer<typeof KpiDefinitionSchema>
export type KpiDefinitionList = z.infer<typeof KpiDefinitionListSchema>
export type SaveKpiDefinitionRequest = z.infer<typeof SaveKpiDefinitionRequestSchema>
export type DeflectionReportRequest = z.infer<typeof DeflectionReportRequestSchema>
export type DeflectionReport = z.infer<typeof DeflectionReportSchema>
export type DeflectionDrilldownRow = z.infer<typeof DeflectionDrilldownRowSchema>
export type DeflectionDrilldown = z.infer<typeof DeflectionDrilldownSchema>

export const DashboardTileSchema = z.enum([
	"inquiry-volume",
	"by-category",
	"by-language",
	"by-channel",
	"escalations",
	"response-time",
	"sentiment",
	"customer-concerns",
	"category-trends",
])

export const AnalyticsDashboardFiltersSchema = z
	.object({
		startDate: z.string().date(),
		endDate: z.string().date(),
		category: z
			.string()
			.regex(/^[a-z0-9][a-z0-9_-]{0,63}$/)
			.optional(),
		language: z
			.string()
			.regex(/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/)
			.optional(),
		channel: z
			.string()
			.regex(/^[a-z0-9][a-z0-9_-]{0,63}$/)
			.optional(),
	})
	.refine(filters => filters.startDate <= filters.endDate, {
		message: "startDate must be on or before endDate",
		path: ["endDate"],
	})

export const AnalyticsDashboardSchema = z.object({
	availableFilters: z.object({
		categories: z.array(z.string()),
		languages: z.array(z.string()),
		channels: z.array(z.string()),
	}),
	daily: z.array(z.object({ date: z.string().date(), count: z.number().int().nonnegative() })),
	byCategory: z.array(z.object({ code: z.string(), count: z.number().int().nonnegative() })),
	byLanguage: z.array(z.object({ code: z.string(), count: z.number().int().nonnegative() })),
	byChannel: z.array(z.object({ code: z.string(), count: z.number().int().nonnegative() })),
	inquiries: z.number().int().nonnegative(),
	escalations: z.number().int().nonnegative(),
	escalationRate: z.number().min(0).max(1).nullable(),
	medianResponseTimeMs: z.number().nonnegative().nullable(),
	p95ResponseTimeMs: z.number().nonnegative().nullable(),
	customerInsights: z.object({
		sentiment: z.array(
			z.object({
				label: z.enum(["positive", "neutral", "negative"]),
				count: z.number().int().nonnegative(),
				share: z.number().min(0).max(1),
			})
		),
		helpfulRatingShare: z.number().min(0).max(1).nullable(),
		concernsAvailable: z.boolean(),
		concernsSampled: z.boolean(),
		topConcerns: z.array(
			z.object({
				topic: z.string(),
				category: z.string(),
				language: z.string(),
				count: z.number().int().nonnegative(),
				change: z.number().int(),
			})
		),
		risingCategories: z.array(
			z.object({
				category: z.string(),
				count: z.number().int().nonnegative(),
				previousCount: z.number().int().nonnegative(),
				changePercent: z.number().nonnegative(),
				startDate: z.string().date(),
			})
		),
	}),
})

export const DashboardLayoutSchema = z
	.object({ tiles: z.array(DashboardTileSchema).max(9) })
	.refine(layout => new Set(layout.tiles).size === layout.tiles.length, {
		message: "Dashboard tiles must be unique",
		path: ["tiles"],
	})

export type AnalyticsDashboardFilters = z.infer<typeof AnalyticsDashboardFiltersSchema>
export type AnalyticsDashboard = z.infer<typeof AnalyticsDashboardSchema>
export type DashboardTile = z.infer<typeof DashboardTileSchema>
export type DashboardLayout = z.infer<typeof DashboardLayoutSchema>

export const MonitoringRequestSchema = z
	.object({
		from: z.string().date(),
		to: z.string().date(),
		groupBy: z.enum(["language", "category"]).optional(),
	})
	.refine(value => value.from <= value.to, {
		message: "from must be on or before to",
		path: ["to"],
	})

export const MonitoringLimitSchema = z
	.object({
		confidentMin: z.number().min(0).max(1).optional(),
		uncertainMax: z.number().min(0).max(1).optional(),
		blockedMax: z.number().min(0).max(1).optional(),
		failedMax: z.number().min(0).max(1).optional(),
		latencyP95MaxMs: z.number().positive().optional(),
		retrievalHitMin: z.number().min(0).max(1).optional(),
	})
	.strict()

export const MonitoringAllowanceSchema = z
	.object({
		requests: z.record(z.string().min(1), z.number().int().positive()).default({}),
		tokens: z.record(z.string().min(1), z.number().int().positive()).default({}),
	})
	.strict()

export const MonitoringSettingsSchema = z.object({
	limits: MonitoringLimitSchema,
	monthlyUsageAllowance: MonitoringAllowanceSchema,
})

export const InaccurateAnswerRequestSchema = z.object({
	messageId: z.string().uuid(),
	note: z.string().trim().min(1).max(2000),
})

export const MonitoringReportSchema = z.object({
	from: z.string().date(),
	to: z.string().date(),
	groupBy: z.enum(["language", "category"]).nullable(),
	answers: z.object({
		total: z.number().int().nonnegative(),
		confidentRate: z.number().min(0).max(1).nullable(),
		uncertainRate: z.number().min(0).max(1).nullable(),
		blockedRate: z.number().min(0).max(1).nullable(),
		failedRate: z.number().min(0).max(1).nullable(),
		medianLatencyMs: z.number().nonnegative().nullable(),
		p95LatencyMs: z.number().nonnegative().nullable(),
		retrievalHitRate: z.number().min(0).max(1).nullable(),
		inaccurateCount: z.number().int().nonnegative(),
	}),
	breakdown: z.array(
		z.object({
			key: z.string(),
			total: z.number().int().nonnegative(),
			confidentRate: z.number().min(0).max(1).nullable(),
			uncertainRate: z.number().min(0).max(1).nullable(),
			blockedRate: z.number().min(0).max(1).nullable(),
			failedRate: z.number().min(0).max(1).nullable(),
			medianLatencyMs: z.number().nonnegative().nullable(),
			p95LatencyMs: z.number().nonnegative().nullable(),
			retrievalHitRate: z.number().min(0).max(1).nullable(),
		})
	),
	providers: z.array(
		z.object({
			provider: z.string(),
			available: z.enum(["up", "down", "unauthorized", "unknown"]),
			failovers: z.number().int().nonnegative().nullable(),
			requests: z.number().int().nonnegative(),
			tokens: z.number().int().nonnegative(),
			requestAllowance: z.number().int().positive().nullable(),
			tokenAllowance: z.number().int().positive().nullable(),
			requestUsageRate: z.number().nonnegative().nullable(),
			tokenUsageRate: z.number().nonnegative().nullable(),
			requestUsageFlag: z.enum(["normal", "warning", "limit"]).nullable(),
			tokenUsageFlag: z.enum(["normal", "warning", "limit"]).nullable(),
		})
	),
	limits: MonitoringLimitSchema,
	needsAttention: z.array(
		z.object({
			metric: z.string(),
			actual: z.number(),
			limit: z.number(),
			comparison: z.enum(["min", "max"]),
			conversationIds: z.array(z.string().uuid()),
		})
	),
	inaccurateCandidates: z.array(
		z.object({
			messageId: z.string().uuid(),
			conversationId: z.string().uuid(),
			category: z.string().nullable(),
			language: z.string().nullable(),
			flaggedAt: z.string().datetime(),
			note: z.string().nullable(),
		})
	),
	answersForReview: z.array(
		z.object({
			messageId: z.string().uuid(),
			conversationId: z.string().uuid(),
			category: z.string().nullable(),
			language: z.string().nullable(),
			confidence: z.number().min(0).max(1).nullable(),
			answerKind: z.enum(["answer", "uncertain", "refusal", "tool"]).nullable(),
		})
	),
	traceViewerUrl: z.string().url().nullable(),
	traces: z.array(
		z.object({
			conversationId: z.string().uuid(),
			traceId: z.string().min(1),
			url: z.string().url(),
		})
	),
})

export type MonitoringRequest = z.infer<typeof MonitoringRequestSchema>
export type MonitoringLimit = z.infer<typeof MonitoringLimitSchema>
export type MonitoringAllowance = z.infer<typeof MonitoringAllowanceSchema>
export type MonitoringSettings = z.infer<typeof MonitoringSettingsSchema>
export type MonitoringReport = z.infer<typeof MonitoringReportSchema>
