import { Injectable } from "@nestjs/common"
import { ORPCError } from "@orpc/server"
import { and, desc, eq, gte, lt, sql } from "drizzle-orm"

import {
	findSummaryNumberReferences,
	type ManagementSummary,
	type ManagementSummaryFigures,
	type ManagementSummaryPeriod,
} from "@repo/contracts"
import { interactionEvents, managementSummaries, users } from "@repo/db/schema"

import { AuditService } from "@/common/audit/audit.service"
import { db } from "@/common/database/database.client"
import { RagGatewayService } from "@/modules/v1/corpus/rag-gateway.service"

import { AnalyticsDashboardService } from "./analytics-dashboard.service"
import { DeflectionKpiService } from "./deflection-kpi.service"

export function canExportManagementSummary(status: string) {
	return status === "approved"
}

@Injectable()
export class ManagementSummariesService {
	constructor(
		private readonly dashboardService: AnalyticsDashboardService,
		private readonly deflectionService: DeflectionKpiService,
		private readonly ragGateway: RagGatewayService,
		private readonly audit: AuditService
	) {}

	async generate(period: ManagementSummaryPeriod, actorId: string, requestId: string) {
		const days =
			Math.floor(
				(Date.parse(`${period.endDate}T00:00:00Z`) -
					Date.parse(`${period.startDate}T00:00:00Z`)) /
					86400000
			) + 1
		const previousEnd = shiftDate(period.startDate, -1)
		const previous = { startDate: shiftDate(previousEnd, -(days - 1)), endDate: previousEnd }
		const [
			currentDashboard,
			previousDashboard,
			currentSentiment,
			previousSentiment,
			currentDeflection,
			previousDeflection,
		] = await Promise.all([
			this.dashboardService.getDashboard(period),
			this.dashboardService.getDashboard(previous),
			this.getSentiment(period.startDate, period.endDate),
			this.getSentiment(previous.startDate, previous.endDate),
			this.deflectionService.report({ from: period.startDate, to: period.endDate }),
			this.deflectionService.report({ from: previous.startDate, to: previous.endDate }),
		])
		const figures: ManagementSummaryFigures = {
			inquiries: currentDashboard.inquiries,
			previousInquiries: previousDashboard.inquiries,
			escalations: currentDashboard.escalations,
			previousEscalations: previousDashboard.escalations,
			escalationRate: currentDashboard.escalationRate,
			previousEscalationRate: previousDashboard.escalationRate,
			medianResponseTimeMs: currentDashboard.medianResponseTimeMs,
			previousMedianResponseTimeMs: previousDashboard.medianResponseTimeMs,
			p95ResponseTimeMs: currentDashboard.p95ResponseTimeMs,
			previousP95ResponseTimeMs: previousDashboard.p95ResponseTimeMs,
			byCategory: currentDashboard.byCategory,
			previousByCategory: previousDashboard.byCategory,
			sentiment: currentSentiment,
			previousSentiment,
			deflection: {
				version: currentDeflection.definition.version,
				numerator: currentDeflection.numerator,
				denominator: currentDeflection.denominator,
				rate: currentDeflection.rate,
			},
			previousDeflection: {
				version: previousDeflection.definition.version,
				numerator: previousDeflection.numerator,
				denominator: previousDeflection.denominator,
				rate: previousDeflection.rate,
			},
		}
		const draft = await this.ragGateway.draftManagementSummary({
			period,
			figures,
			userId: actorId,
			requestId,
		})
		const row = await db.transaction(async tx => {
			const [created] = await tx
				.insert(managementSummaries)
				.values({ period, figures, draft, status: "draft" })
				.returning()
			if (!created) throw new Error("Management summary was not stored")
			await this.audit.writeAudit(
				{
					actorId,
					actorType: "user",
					action: "analytics.management_summary.generated",
					resourceType: "management_summaries",
					resourceId: created.id,
					after: { period, figures, status: "draft" },
				},
				tx
			)
			return created
		})
		return this.present(row, null)
	}

	async list() {
		const rows = await db
			.select({ row: managementSummaries, approvedByName: users.name })
			.from(managementSummaries)
			.leftJoin(users, eq(managementSummaries.approvedBy, users.id))
			.orderBy(desc(managementSummaries.createdAt))
		return rows.map(({ row, approvedByName }) => this.present(row, approvedByName))
	}

	async get(id: string) {
		const [result] = await db
			.select({ row: managementSummaries, approvedByName: users.name })
			.from(managementSummaries)
			.leftJoin(users, eq(managementSummaries.approvedBy, users.id))
			.where(eq(managementSummaries.id, id))
			.limit(1)
		if (!result) throw new ORPCError("NOT_FOUND", { message: "Management summary not found" })
		return this.present(result.row, result.approvedByName)
	}

	async approve(id: string, draft: string, actorId: string) {
		const before = await this.get(id)
		if (before.status !== "draft")
			throw new ORPCError("CONFLICT", { message: "Only draft summaries can be approved" })
		const { row, user } = await db.transaction(async tx => {
			const [updated] = await tx
				.update(managementSummaries)
				.set({ draft, status: "approved", approvedBy: actorId })
				.where(and(eq(managementSummaries.id, id), eq(managementSummaries.status, "draft")))
				.returning()
			if (!updated)
				throw new ORPCError("CONFLICT", { message: "Only draft summaries can be approved" })
			const [approver] = await tx
				.select({ name: users.name })
				.from(users)
				.where(eq(users.id, actorId))
				.limit(1)
			await this.audit.writeAudit(
				{
					actorId,
					actorType: "user",
					action: "analytics.management_summary.approved",
					resourceType: "management_summaries",
					resourceId: id,
					before: { draft: before.draft, status: before.status },
					after: { draft, status: "approved", approvedBy: actorId },
				},
				tx
			)
			return { row: updated, user: approver }
		})
		return this.present(row, user?.name ?? null)
	}

	async discard(id: string, actorId: string) {
		const before = await this.get(id)
		if (before.status !== "draft")
			throw new ORPCError("CONFLICT", { message: "Only draft summaries can be discarded" })
		const row = await db.transaction(async tx => {
			const [updated] = await tx
				.update(managementSummaries)
				.set({ status: "discarded" })
				.where(and(eq(managementSummaries.id, id), eq(managementSummaries.status, "draft")))
				.returning()
			if (!updated)
				throw new ORPCError("CONFLICT", {
					message: "Only draft summaries can be discarded",
				})
			await this.audit.writeAudit(
				{
					actorId,
					actorType: "user",
					action: "analytics.management_summary.discarded",
					resourceType: "management_summaries",
					resourceId: id,
					before: { status: "draft" },
					after: { status: "discarded" },
				},
				tx
			)
			return updated
		})
		return this.present(row, null)
	}

	async export(id: string, actorId: string) {
		const summary = await this.get(id)
		if (!canExportManagementSummary(summary.status))
			throw new ORPCError("FORBIDDEN", { message: "Only approved summaries can be exported" })
		await this.audit.writeAudit({
			actorId,
			actorType: "user",
			action: "analytics.management_summary.exported",
			resourceType: "management_summaries",
			resourceId: id,
			after: { status: summary.status },
		})
		return {
			filename: `management-summary-${summary.period.startDate}-${summary.period.endDate}.txt`,
			contentType: "text/plain; charset=utf-8",
			contentBase64: Buffer.from(summary.draft, "utf8").toString("base64"),
		}
	}

	private async getSentiment(startDate: string, endDate: string) {
		const start = sql`${startDate}::date::timestamp AT TIME ZONE 'Asia/Manila'`
		const end = sql`(${endDate}::date + interval '1 day')::timestamp AT TIME ZONE 'Asia/Manila'`
		const rows = await db
			.select({
				label: sql<string>`${interactionEvents.payload}->>'sentiment'`,
				count: sql<number>`count(*)::int`,
			})
			.from(interactionEvents)
			.where(
				and(
					eq(interactionEvents.kind, "sentiment_labelled"),
					gte(interactionEvents.occurredAt, start),
					lt(interactionEvents.occurredAt, end)
				)
			)
			.groupBy(sql`${interactionEvents.payload}->>'sentiment'`)
		const total = rows.reduce((sum, row) => sum + Number(row.count), 0)
		return (["positive", "neutral", "negative"] as const).map(label => {
			const count = Number(rows.find(row => row.label === label)?.count ?? 0)
			return { label, count, share: total ? count / total : 0 }
		})
	}

	private present(
		row: typeof managementSummaries.$inferSelect,
		approvedByName: string | null
	): ManagementSummary {
		const figures = row.figures as ManagementSummaryFigures
		return {
			id: row.id,
			period: row.period as ManagementSummaryPeriod,
			draft: row.draft,
			figures,
			status: row.status as ManagementSummary["status"],
			approvedBy: row.approvedBy,
			approvedByName,
			createdAt: row.createdAt.toISOString(),
			numberReferences: findSummaryNumberReferences(row.draft, figures),
		}
	}
}

function shiftDate(value: string, days: number) {
	const date = new Date(`${value}T00:00:00.000Z`)
	date.setUTCDate(date.getUTCDate() + days)
	return date.toISOString().slice(0, 10)
}
