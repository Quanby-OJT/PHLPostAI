import { Module } from "@nestjs/common"

import { RbacModule } from "@/common/rbac/rbac.module"
import { AssistantModule } from "@/modules/v1/assistant/assistant.module"
import { RagGatewayService } from "@/modules/v1/corpus/rag-gateway.service"

import { AnalyticsCustomerInsightsService } from "./analytics-customer-insights.service"
import { AnalyticsDashboardService } from "./analytics-dashboard.service"
import { AnalyticsOverviewService } from "./analytics-overview.service"
import { AnalyticsController } from "./analytics.controller"
import { DeflectionKpiService } from "./deflection-kpi.service"
import { EventService } from "./event.service"
import { ManagementSummariesService } from "./management-summaries.service"
import { ScamTrendsService } from "./scam-trends.service"

@Module({
	imports: [RbacModule, AssistantModule],
	controllers: [AnalyticsController],
	providers: [
		EventService,
		AnalyticsOverviewService,
		DeflectionKpiService,
		AnalyticsDashboardService,
		AnalyticsCustomerInsightsService,
		RagGatewayService,
		ScamTrendsService,
		ManagementSummariesService,
		RagGatewayService,
	],
	exports: [EventService],
})
export class AnalyticsModule {}
