import { REQUIRED_PERMISSIONS_KEY } from "@/shared/decorators/require-permissions.decorator"

import { ReportsController } from "./reports.controller"

jest.mock("@orpc/nest", () => ({
	Implement: () => (_target: unknown, _key: string | symbol, descriptor: PropertyDescriptor) =>
		descriptor,
}))
jest.mock("@orpc/server", () => ({ implement: () => ({ handler: (handler: unknown) => handler }) }))
jest.mock("@thallesp/nestjs-better-auth", () => ({
	Session: () => () => undefined,
	AllowAnonymous: () => () => undefined,
}))
jest.mock("@/common/audit/audit.service", () => ({ AuditService: class AuditService {} }))
jest.mock("@/config/api-versions.config", () => ({
	v1: {
		reports: {
			reports: { list: {}, run: {}, export: {} },
			schedules: { list: {}, create: {}, update: {}, delete: {} },
			files: { list: {}, get: {} },
		},
	},
}))

describe("ANL-7 report permissions", () => {
	it("lets viewers or exporters list and run reports", () => {
		for (const method of ["listReports", "runReport", "listFiles"] as const) {
			expect(
				Reflect.getMetadata(REQUIRED_PERMISSIONS_KEY, ReportsController.prototype[method])
			).toEqual({ any: ["reports.reports.view", "reports.reports.export"] })
		}
	})

	it("requires export permission to export or download generated files", () => {
		for (const method of ["exportReport", "getFile"] as const) {
			expect(
				Reflect.getMetadata(REQUIRED_PERMISSIONS_KEY, ReportsController.prototype[method])
			).toEqual(["reports.reports.export"])
		}
	})

	it("audits a successful export with the report key, format, and applied filters", async () => {
		const exported = {
			filename: "knowledge-gaps.csv",
			contentType: "text/csv",
			content: "",
			encoding: "utf8",
		}
		const reportsService = { export: jest.fn().mockResolvedValue(exported) }
		const schedulesService = { getFileWithAuditDetails: jest.fn() }
		const auditService = { writeAudit: jest.fn().mockResolvedValue(undefined) }
		const controller = new ReportsController(
			reportsService as never,
			schedulesService as never,
			auditService as never
		)
		const handler = (await controller.exportReport(
			{ user: { id: "user-1" } } as never,
			{ id: "request-1" } as never
		)) as unknown as (context: {
			input: { key: string; filters: Record<string, string>; format: "csv" }
		}) => Promise<unknown>

		await expect(
			handler({ input: { key: "knowledge-gaps", filters: { category: "rates" }, format: "csv" } })
		).resolves.toEqual(exported)
		expect(auditService.writeAudit).toHaveBeenCalledWith({
			actorId: "user-1",
			actorType: "user",
			action: "reports.export",
			resourceType: "report",
			resourceId: "knowledge-gaps",
			after: { reportKey: "knowledge-gaps", format: "csv", filters: { category: "rates" } },
		})
	})

	it("audits successful stored-file downloads with the scheduled report filters", async () => {
		const file = { id: "file-1", reportKey: "customer-service-performance", format: "xlsx" }
		const schedulesService = {
			getFileWithAuditDetails: jest.fn().mockResolvedValue({
				file,
				filters: { reportPeriod: "previous_calendar_month" },
			}),
		}
		const auditService = { writeAudit: jest.fn().mockResolvedValue(undefined) }
		const controller = new ReportsController(
			{} as never,
			schedulesService as never,
			auditService as never
		)
		const handler = (await controller.getFile({
			user: { id: "user-2" },
		} as never)) as unknown as (context: { input: { id: string } }) => Promise<unknown>

		await expect(handler({ input: { id: "file-1" } })).resolves.toEqual(file)
		expect(auditService.writeAudit).toHaveBeenCalledWith({
			actorId: "user-2",
			actorType: "user",
			action: "reports.file.download",
			resourceType: "report_file",
			resourceId: "file-1",
			after: {
				reportKey: "customer-service-performance",
				format: "xlsx",
				filters: { reportPeriod: "previous_calendar_month" },
			},
		})
	})

	it("requires schedule management to configure monthly reports", () => {
		for (const method of [
			"listSchedules",
			"createSchedule",
			"updateSchedule",
			"deleteSchedule",
		] as const) {
			expect(
				Reflect.getMetadata(REQUIRED_PERMISSIONS_KEY, ReportsController.prototype[method])
			).toEqual(["reports.schedules.manage"])
		}
	})
})
