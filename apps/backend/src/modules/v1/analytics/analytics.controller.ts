import { Controller, Header, Req, UnauthorizedException } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"
import type { Request } from "express"

import { v1 } from "@/config/api-versions.config"
import { RequirePermissions } from "@/shared/decorators/require-permissions.decorator"

import { AnalyticsCustomerInsightsService } from "./analytics-customer-insights.service"
import { AnalyticsDashboardService } from "./analytics-dashboard.service"
import { AnalyticsOverviewService } from "./analytics-overview.service"
import { DeflectionKpiService } from "./deflection-kpi.service"
import { ScamTrendsService } from "./scam-trends.service"

type RequestWithSession = Request & { session?: { user?: { id?: string } } }

@Controller()
export class AnalyticsController {
	constructor(
		private readonly analyticsOverviewService: AnalyticsOverviewService,
		private readonly deflectionKpiService: DeflectionKpiService,
		private readonly analyticsDashboardService: AnalyticsDashboardService,
		private readonly scamTrendsService: ScamTrendsService,
		private readonly customerInsightsService: AnalyticsCustomerInsightsService
	) {}

	@RequirePermissions("analytics.dashboard.view")
	@Implement(v1.analytics.overview)
	async overview() {
		return implement(v1.analytics.overview).handler(async () =>
			this.analyticsOverviewService.getToday()
		)
	}

	@RequirePermissions("analytics.dashboard.view")
	@Implement(v1.analytics.deflectionReport)
	async deflectionReport() {
		return implement(v1.analytics.deflectionReport).handler(async ({ input }) =>
			this.deflectionKpiService.report(input)
		)
	}

	@RequirePermissions("analytics.dashboard.view")
	@Implement(v1.analytics.dashboard)
	async dashboard() {
		return implement(v1.analytics.dashboard).handler(async ({ input }) => {
			const [dashboard, customerInsights] = await Promise.all([
				this.analyticsDashboardService.getDashboard(input),
				this.customerInsightsService.getCustomerInsights(input),
			])
			return { ...dashboard, customerInsights }
		})
	}

	@RequirePermissions("scam.reports.view")
	@Header("Cache-Control", "private, no-store")
	@Implement(v1.analytics.scamTrends)
	async scamTrends() {
		return implement(v1.analytics.scamTrends).handler(async ({ input }) =>
			this.scamTrendsService.getTrends(input)
		)
	}

	@RequirePermissions("analytics.dashboard.view")
	@Implement(v1.analytics.deflectionDrilldown)
	async deflectionDrilldown() {
		return implement(v1.analytics.deflectionDrilldown).handler(async ({ input }) =>
			this.deflectionKpiService.drilldown(input)
		)
	}

	@RequirePermissions("analytics.dashboard.view")
	@Implement(v1.analytics.getLayout)
	async getLayout(@Req() request: RequestWithSession) {
		return implement(v1.analytics.getLayout).handler(async () =>
			this.analyticsDashboardService.getLayout(this.requireUserId(request))
		)
	}

	@RequirePermissions("analytics.dashboard.view")
	@Implement(v1.analytics.listKpiDefinitions)
	async listKpiDefinitions() {
		return implement(v1.analytics.listKpiDefinitions).handler(async () =>
			this.deflectionKpiService.listDefinitions()
		)
	}

	@RequirePermissions("analytics.kpi.manage")
	@Implement(v1.analytics.saveKpiDefinition)
	async saveKpiDefinition(@Session() session: UserSession) {
		return implement(v1.analytics.saveKpiDefinition).handler(async ({ input }) =>
			this.deflectionKpiService.approveVersion(input, { userId: session.user.id })
		)
	}

	@RequirePermissions("analytics.dashboard.view")
	@Implement(v1.analytics.saveLayout)
	async saveLayout(@Req() request: RequestWithSession) {
		return implement(v1.analytics.saveLayout).handler(async ({ input }) =>
			this.analyticsDashboardService.saveLayout(this.requireUserId(request), input)
		)
	}

	private requireUserId(request: RequestWithSession): string {
		const userId = request.session?.user?.id
		if (!userId) throw new UnauthorizedException("Authentication required")
		return userId
	}
}
