import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	AnalyticsDashboardFiltersSchema,
	AnalyticsDashboardSchema,
	AnalyticsOverviewSchema,
	DashboardLayoutSchema,
	DeflectionDrilldownSchema,
	DeflectionReportRequestSchema,
	DeflectionReportSchema,
	InaccurateAnswerRequestSchema,
	KpiDefinitionListSchema,
	KpiDefinitionSchema,
	MonitoringReportSchema,
	MonitoringRequestSchema,
	MonitoringSettingsSchema,
	SaveKpiDefinitionRequestSchema,
	ScamTrendsFiltersSchema,
	ScamTrendsSchema,
} from "./analytics.schema.js"

export const analyticsContract = {
	monitoring: oc
		.route({
			method: "GET",
			path: "/analytics/monitoring",
			summary: "AI service performance monitoring",
			tags: ["Analytics"],
		})
		.input(MonitoringRequestSchema)
		.output(MonitoringReportSchema),
	monitoringSettings: oc
		.route({
			method: "PUT",
			path: "/analytics/monitoring/settings",
			summary: "Configure monitoring limits and monthly provider allowances",
			tags: ["Analytics"],
		})
		.input(MonitoringSettingsSchema)
		.output(MonitoringSettingsSchema),
	markInaccurate: oc
		.route({
			method: "POST",
			path: "/analytics/monitoring/inaccurate",
			summary: "Mark an assistant answer inaccurate",
			tags: ["Analytics"],
		})
		.input(InaccurateAnswerRequestSchema)
		.output(z.object({ messageId: z.string().uuid(), flaggedAt: z.string().datetime() })),
	overview: oc
		.route({
			method: "GET",
			path: "/analytics/overview",
			summary: "Today's interaction counts",
			description:
				"Return today's conversation, answer, tracking lookup, and escalation counts from append-only interaction events.",
			tags: ["Analytics"],
		})
		.output(AnalyticsOverviewSchema),
	deflectionReport: oc
		.route({
			method: "GET",
			path: "/analytics/deflection",
			summary: "Deflection KPI report",
			tags: ["Analytics"],
		})
		.input(DeflectionReportRequestSchema)
		.output(DeflectionReportSchema),
	deflectionDrilldown: oc
		.route({
			method: "GET",
			path: "/analytics/deflection/conversations",
			summary: "Conversations counted by the deflection KPI",
			tags: ["Analytics"],
		})
		.input(DeflectionReportRequestSchema)
		.output(DeflectionDrilldownSchema),
	listKpiDefinitions: oc
		.route({
			method: "GET",
			path: "/analytics/kpi-definitions",
			summary: "List approved deflection KPI definition versions",
			tags: ["Analytics"],
		})
		.output(KpiDefinitionListSchema),
	saveKpiDefinition: oc
		.route({
			method: "POST",
			path: "/analytics/kpi-definitions",
			summary: "Approve a new deflection KPI definition version",
			tags: ["Analytics"],
		})
		.input(SaveKpiDefinitionRequestSchema)
		.output(KpiDefinitionSchema),
	dashboard: oc
		.route({
			method: "GET",
			path: "/analytics/dashboard",
			summary: "Management dashboard aggregates",
			tags: ["Analytics"],
		})
		.input(AnalyticsDashboardFiltersSchema)
		.output(AnalyticsDashboardSchema),
	scamTrends: oc
		.route({
			method: "GET",
			path: "/analytics/scam-trends",
			summary: "Scam reporting trends",
			tags: ["Analytics"],
		})
		.input(ScamTrendsFiltersSchema)
		.output(ScamTrendsSchema),
	getLayout: oc
		.route({
			method: "GET",
			path: "/analytics/dashboard/layout",
			summary: "Saved management dashboard layout",
			tags: ["Analytics"],
		})
		.output(DashboardLayoutSchema),
	saveLayout: oc
		.route({
			method: "PUT",
			path: "/analytics/dashboard/layout",
			summary: "Save management dashboard layout",
			tags: ["Analytics"],
		})
		.input(DashboardLayoutSchema)
		.output(DashboardLayoutSchema),
}
