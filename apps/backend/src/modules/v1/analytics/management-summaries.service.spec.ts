import { db } from "@/common/database/database.client"

import { ManagementSummariesService } from "./management-summaries.service"

jest.mock("@orpc/server", () => ({
	ORPCError: class ORPCError extends Error {
		code: string
		constructor(code: string, options?: { message?: string }) {
			super(options?.message ?? code)
			this.code = code
		}
	},
}))
jest.mock("@repo/contracts", () => ({
	findSummaryNumberReferences: () => [],
}))
jest.mock("@/common/database/database.client", () => ({
	db: { transaction: jest.fn(), select: jest.fn() },
}))
jest.mock("@/modules/v1/corpus/rag-gateway.service", () => ({
	RagGatewayService: class {},
}))

function selectResult(result: unknown[]) {
	const query = {
		from: () => query,
		leftJoin: () => query,
		where: () => query,
		limit: async () => result,
	}
	return query
}

function sentimentResult(result: { label: string; count: number }[]) {
	const query = { from: () => query, where: () => query, groupBy: async () => result }
	return query
}

describe("ManagementSummariesService", () => {
	it("stores the exact aggregate figure snapshot passed to the drafting service", async () => {
		const inserted: Array<Record<string, unknown>> = []
		const saved = {
			id: "00000000-0000-4000-8000-000000000001",
			period: { startDate: "2026-11-01", endDate: "2026-11-30" },
			draft: "Inquiries rose from 80 to 100.",
			figures: {},
			status: "draft",
			approvedBy: null,
			createdAt: new Date("2026-12-01T00:00:00Z"),
		}
		const tx = {
			insert: () => ({
				values: (value: Record<string, unknown>) => {
					inserted.push(value)
					return { returning: async () => [{ ...saved, ...value }] }
				},
			}),
		}
		;(db.transaction as jest.Mock).mockImplementation(async callback => callback(tx))
		const dashboard = {
			inquiries: 100,
			escalations: 10,
			escalationRate: 0.1,
			medianResponseTimeMs: 2500,
			p95ResponseTimeMs: 5000,
			byCategory: [{ code: "tracking", count: 60 }],
		}
		const previousDashboard = { ...dashboard, inquiries: 80, escalations: 8 }
		;(db.select as jest.Mock).mockReturnValue(
			sentimentResult([{ label: "positive", count: 4 }])
		)
		const deflection = { definition: { version: 2 }, numerator: 5, denominator: 8, rate: 0.625 }
		const dashboardService = {
			getDashboard: jest
				.fn()
				.mockResolvedValueOnce(dashboard)
				.mockResolvedValueOnce(previousDashboard),
		}
		const deflectionService = { report: jest.fn().mockResolvedValue(deflection) }
		const ragGateway = {
			draftManagementSummary: jest.fn().mockResolvedValue("Inquiries rose from 80 to 100."),
		}
		const audit = { writeAudit: jest.fn() }
		const service = new ManagementSummariesService(
			dashboardService as never,
			deflectionService as never,
			ragGateway as never,
			audit as never
		)
		const period = { startDate: "2026-11-01", endDate: "2026-11-30" }
		const startedAt = Date.now()
		const result = await service.generate(period, "staff-1", "req-1")
		expect(Date.now() - startedAt).toBeLessThan(60_000)
		expect(inserted[0]?.figures).toEqual(
			ragGateway.draftManagementSummary.mock.calls[0]?.[0].figures
		)
		expect(result.figures.inquiries).toBe(100)
		expect(result.figures.previousInquiries).toBe(80)
		expect(result.figures.deflection.version).toBe(2)
		expect(audit.writeAudit).toHaveBeenCalledWith(
			expect.objectContaining({
				action: "analytics.management_summary.generated",
				after: expect.objectContaining({ figures: inserted[0]?.figures }),
			}),
			tx
		)
	})

	it("only permits exporting approved summaries", async () => {
		const row = {
			id: "00000000-0000-4000-8000-000000000001",
			period: { startDate: "2026-11-01", endDate: "2026-11-30" },
			draft: "Draft",
			figures: {},
			status: "draft",
			approvedBy: null,
			createdAt: new Date(),
		}
		;(db.select as jest.Mock).mockReturnValue(selectResult([{ row, approvedByName: null }]))
		const service = new ManagementSummariesService(
			{} as never,
			{} as never,
			{} as never,
			{ writeAudit: jest.fn() } as never
		)
		await expect(service.export(row.id, "staff-1")).rejects.toMatchObject({ code: "FORBIDDEN" })
	})

	it("exports an approved draft and audits the download", async () => {
		const row = {
			id: "00000000-0000-4000-8000-000000000001",
			period: { startDate: "2026-11-01", endDate: "2026-11-30" },
			draft: "Inquiries rose from 80 to 100.",
			figures: {},
			status: "approved",
			approvedBy: "reviewer-1",
			createdAt: new Date("2026-12-01T00:00:00Z"),
		}
		;(db.select as jest.Mock).mockReturnValue(selectResult([{ row, approvedByName: "Alex Reviewer" }]))
		const audit = { writeAudit: jest.fn().mockResolvedValue(undefined) }
		const service = new ManagementSummariesService(
			{} as never,
			{} as never,
			{} as never,
			audit as never
		)

		const result = await service.export(row.id, "staff-1")
		expect(result).toEqual({
			filename: "management-summary-2026-11-01-2026-11-30.txt",
			contentType: "text/plain; charset=utf-8",
			contentBase64: Buffer.from(row.draft, "utf8").toString("base64"),
		})
		expect(Buffer.from(result.contentBase64, "base64").toString("utf8")).toBe(row.draft)
		expect(audit.writeAudit).toHaveBeenCalledWith(
			expect.objectContaining({
				action: "analytics.management_summary.exported",
				resourceId: row.id,
				after: { status: "approved" },
			})
		)
	})

	it("records the editor as approver and changes the draft to approved", async () => {
		const id = "00000000-0000-4000-8000-000000000001"
		const row = {
			id,
			period: { startDate: "2026-11-01", endDate: "2026-11-30" },
			draft: "Original 4",
			figures: {},
			status: "draft",
			approvedBy: null,
			createdAt: new Date(),
		}
		;(db.select as jest.Mock).mockReturnValue(selectResult([{ row, approvedByName: null }]))
		const changed = { ...row, draft: "Reviewed 4", status: "approved", approvedBy: "staff-1" }
		const tx = {
			update: () => ({
				set: () => ({ where: () => ({ returning: async () => [changed] }) }),
			}),
			select: () => selectResult([{ name: "Alex Reviewer" }]),
		}
		;(db.transaction as jest.Mock).mockImplementation(async callback => callback(tx))
		const audit = { writeAudit: jest.fn() }
		const service = new ManagementSummariesService(
			{} as never,
			{} as never,
			{} as never,
			audit as never
		)
		const result = await service.approve(id, "Reviewed 4", "staff-1")
		expect(result).toMatchObject({
			draft: "Reviewed 4",
			status: "approved",
			approvedBy: "staff-1",
			approvedByName: "Alex Reviewer",
		})
		expect(audit.writeAudit).toHaveBeenCalledWith(
			expect.objectContaining({
				action: "analytics.management_summary.approved",
				after: expect.objectContaining({ approvedBy: "staff-1" }),
			}),
			tx
		)
	})
})
