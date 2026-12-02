import { REQUIRED_PERMISSIONS_KEY } from "@/shared/decorators/require-permissions.decorator"

import { AnalyticsController } from "./analytics.controller"

jest.mock("@orpc/nest", () => ({ Implement: () => () => undefined }))
jest.mock("@orpc/server", () => ({ implement: () => ({ handler: () => undefined }) }))
jest.mock("@thallesp/nestjs-better-auth", () => ({ Session: () => () => undefined }))
jest.mock("@/config/api-versions.config", () => ({
	v1: {
		analytics: {
			overview: {},
			dashboard: {},
			scamTrends: {},
			deflectionReport: {},
			deflectionDrilldown: {},
			listKpiDefinitions: {},
			saveKpiDefinition: {},
			generateSummary: {},
			listSummaries: {},
			getSummary: {},
			approveSummary: {},
			discardSummary: {},
			exportSummary: {},
		},
	},
}))
jest.mock("./analytics-overview.service", () => ({ AnalyticsOverviewService: class {} }))
jest.mock("./analytics-dashboard.service", () => ({ AnalyticsDashboardService: class {} }))
jest.mock("./deflection-kpi.service", () => ({ DeflectionKpiService: class {} }))
jest.mock("./management-summaries.service", () => ({ ManagementSummariesService: class {} }))
jest.mock("./analytics-customer-insights.service", () => ({
	AnalyticsCustomerInsightsService: class {},
}))
jest.mock("./scam-trends.service", () => ({ ScamTrendsService: class {} }))

describe("AnalyticsController", () => {
	it("requires scam report view permission for scam trends", () => {
		expect(
			Reflect.getMetadata(REQUIRED_PERMISSIONS_KEY, AnalyticsController.prototype.scamTrends)
		).toEqual(["scam.reports.view"])
	})
	it.each(["overview", "dashboard", "getLayout", "saveLayout"])(
		"requires analytics.dashboard.view on %s",
		method => {
			const handler = AnalyticsController.prototype[method as keyof AnalyticsController]
			expect(Reflect.getMetadata(REQUIRED_PERMISSIONS_KEY, handler)).toEqual([
				"analytics.dashboard.view",
			])
		}
	)
	it("requires summary generation permission to create a draft", () => {
		expect(
			Reflect.getMetadata(
				REQUIRED_PERMISSIONS_KEY,
				AnalyticsController.prototype.generateSummary
			)
		).toEqual(["analytics.summaries.generate"])
	})
	it("requires approval permission to approve, discard, or export", () => {
		for (const method of ["approveSummary", "discardSummary", "exportSummary"] as const) {
			expect(
				Reflect.getMetadata(REQUIRED_PERMISSIONS_KEY, AnalyticsController.prototype[method])
			).toEqual(["analytics.summaries.approve"])
		}
	})
	it("requires summary generation permission to create a draft", () => {
		expect(
			Reflect.getMetadata(
				REQUIRED_PERMISSIONS_KEY,
				AnalyticsController.prototype.generateSummary
			)
		).toEqual(["analytics.summaries.generate"])
	})
	it("requires approval permission to approve or export", () => {
		for (const method of ["approveSummary", "discardSummary", "exportSummary"] as const) {
			expect(
				Reflect.getMetadata(REQUIRED_PERMISSIONS_KEY, AnalyticsController.prototype[method])
			).toEqual(["analytics.summaries.approve"])
		}
	})
})
