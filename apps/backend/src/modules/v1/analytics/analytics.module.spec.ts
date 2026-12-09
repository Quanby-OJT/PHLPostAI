import { Test } from "@nestjs/testing"

import { AnalyticsCustomerInsightsService } from "./analytics-customer-insights.service"
import { AnalyticsModule } from "./analytics.module"

jest.mock("@/common/rbac/rbac.module", () => ({ RbacModule: class RbacModule {} }))
jest.mock("@/modules/v1/assistant/assistant-settings.service", () => ({
	AssistantSettingsService: class AssistantSettingsService {},
}))
jest.mock("@/modules/v1/assistant/assistant.module", () => {
	const { Module } = jest.requireActual("@nestjs/common")
	const { AssistantSettingsService } = jest.requireMock(
		"@/modules/v1/assistant/assistant-settings.service"
	)
	class AssistantModule {}
	Module({ providers: [AssistantSettingsService], exports: [AssistantSettingsService] })(
		AssistantModule
	)
	return { AssistantModule }
})
jest.mock("@/modules/v1/corpus/rag-gateway.service", () => ({
	RagGatewayService: class RagGatewayService {},
}))
jest.mock("./analytics-dashboard.service", () => ({
	AnalyticsDashboardService: class AnalyticsDashboardService {},
}))
jest.mock("./analytics-overview.service", () => ({ AnalyticsOverviewService: class {} }))
jest.mock("./management-summaries.service", () => ({ ManagementSummariesService: class {} }))
jest.mock("./analytics.controller", () => ({ AnalyticsController: class AnalyticsController {} }))
jest.mock("./deflection-kpi.service", () => ({
	DeflectionKpiService: class DeflectionKpiService {},
}))
jest.mock("./event.service", () => ({ EventService: class EventService {} }))
jest.mock("./management-summaries.service", () => ({
	ManagementSummariesService: class ManagementSummariesService {},
}))
jest.mock("./scam-trends.service", () => ({ ScamTrendsService: class ScamTrendsService {} }))

describe("AnalyticsModule dependency graph", () => {
	it("resolves the customer insights dependencies", async () => {
		const moduleRef = await Test.createTestingModule({ imports: [AnalyticsModule] }).compile()

		expect(moduleRef.get(AnalyticsCustomerInsightsService)).toBeInstanceOf(
			AnalyticsCustomerInsightsService
		)
		await moduleRef.close()
	})
})
