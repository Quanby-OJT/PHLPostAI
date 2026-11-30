import { REQUIRED_PERMISSIONS_KEY } from "@/shared/decorators/require-permissions.decorator"

import { ReportsController } from "./reports.controller"

jest.mock("@orpc/nest", () => ({ Implement: () => () => undefined }))
jest.mock("@orpc/server", () => ({ implement: () => ({ handler: () => undefined }) }))
jest.mock("@thallesp/nestjs-better-auth", () => ({
	Session: () => () => undefined,
	AllowAnonymous: () => () => undefined,
}))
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
	it("requires view access to list and run reports", () => {
		for (const method of ["listReports", "runReport"] as const) {
			expect(
				Reflect.getMetadata(REQUIRED_PERMISSIONS_KEY, ReportsController.prototype[method])
			).toEqual(["reports.reports.view"])
		}
	})

	it("requires both view and export access to export or download generated files", () => {
		for (const method of ["exportReport", "getFile"] as const) {
			expect(
				Reflect.getMetadata(REQUIRED_PERMISSIONS_KEY, ReportsController.prototype[method])
			).toEqual(["reports.reports.view", "reports.reports.export"])
		}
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
