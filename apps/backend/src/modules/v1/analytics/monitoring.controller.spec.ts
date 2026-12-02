import { REQUIRED_PERMISSIONS_KEY } from "@/shared/decorators/require-permissions.decorator"

import { MonitoringController } from "./monitoring.controller"

jest.mock("@orpc/nest", () => ({ Implement: () => () => undefined }))
jest.mock("@orpc/server", () => ({ implement: () => ({ handler: () => undefined }) }))
jest.mock("@thallesp/nestjs-better-auth", () => ({ Session: () => () => undefined }))
jest.mock("@/config/api-versions.config", () => ({
	v1: { analytics: { monitoring: {}, monitoringSettings: {}, markInaccurate: {} } },
}))
jest.mock("@/common/audit/audit.service", () => ({ AuditService: class {} }))
jest.mock("@/modules/v1/assistant/assistant-settings.service", () => ({
	AssistantSettingsService: class {},
}))
jest.mock("@/modules/v1/customer/conversation.service", () => ({ ConversationService: class {} }))
jest.mock("./monitoring.service", () => ({ MonitoringService: class {} }))

describe("MonitoringController permissions", () => {
	it("requires the monitoring permission for report and inaccurate-answer routes", () => {
		for (const method of ["report", "markInaccurate"] as const) {
			expect(
				Reflect.getMetadata(REQUIRED_PERMISSIONS_KEY, MonitoringController.prototype[method])
			).toEqual(["analytics.monitoring.view"])
		}
	})

	it("requires assistant settings permission to edit monitoring limits and allowances", () => {
		expect(
			Reflect.getMetadata(REQUIRED_PERMISSIONS_KEY, MonitoringController.prototype.updateSettings)
		).toEqual(["settings.assistant.manage"])
	})
})
