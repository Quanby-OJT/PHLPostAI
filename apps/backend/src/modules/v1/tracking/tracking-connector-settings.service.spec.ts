import type { AssistantSettingsService } from "@/modules/v1/assistant/assistant-settings.service"

import { MockTrackingSource } from "./connectors/mock/mock.connector"
import { TrackingConnectorSettingsService } from "./tracking-connector-settings.service"
import { TrackingConnectorRegistry } from "./tracking-connector.registry"
import type { TrackingConfig } from "./tracking.config"

jest.mock("@/config/env.config", () => ({ env: {} }))
jest.mock("@orpc/server", () => ({
	ORPCError: class ORPCError extends Error {
		constructor(
			public readonly code: string,
			options?: { message?: string }
		) {
			super(options?.message ?? code)
		}
	},
}))
jest.mock("@/modules/v1/assistant/assistant-settings.service", () => ({
	AssistantSettingsService: class AssistantSettingsService {},
}))

const CONFIG = { connectorCode: "mock", timeoutMs: 5000 } as TrackingConfig
const SAVED = {
	activeConnector: "mock",
	timeoutMs: 3000,
	credentialsRef: "TRACKING_PHLPOST_API_KEY",
	breakerWaitSeconds: 120,
	cacheSeconds: 30,
}

function serviceWith(stored: unknown) {
	const settings = {
		getTrackingConnectorValue: jest.fn().mockResolvedValue(stored),
		updateTrackingConnectorSettings: jest.fn(async (_before: unknown, after: unknown) => after),
	}
	const service = new TrackingConnectorSettingsService(
		settings as unknown as AssistantSettingsService,
		new TrackingConnectorRegistry([new MockTrackingSource()]),
		CONFIG
	)
	return { service, settings }
}

describe("TrackingConnectorSettingsService (TRK-3)", () => {
	it("uses the environment values until an administrator saves settings", async () => {
		expect(await serviceWith(undefined).service.get()).toEqual({
			activeConnector: "mock",
			timeoutMs: 5000,
			credentialsRef: null,
			breakerWaitSeconds: 60,
			cacheSeconds: 60,
		})
	})

	it("reads the saved settings", async () => {
		expect(await serviceWith(SAVED).service.get()).toEqual(SAVED)
	})

	it.each([
		["an unregistered connector", { ...SAVED, activeConnector: "retired" }],
		["an out-of-range timeout", { ...SAVED, timeoutMs: 10 }],
	])("falls back to the defaults for %s", async (_label, stored) => {
		expect((await serviceWith(stored).service.get()).timeoutMs).toBe(5000)
	})

	it("AC4: saves through the audited settings service with the old and new values", async () => {
		const { service, settings } = serviceWith(undefined)

		await service.update(SAVED, { userId: "admin-1" })

		expect(settings.updateTrackingConnectorSettings).toHaveBeenCalledWith(
			expect.objectContaining({ timeoutMs: 5000 }),
			SAVED,
			{ userId: "admin-1" }
		)
	})

	it("refuses a connector that is not registered", async () => {
		const { service, settings } = serviceWith(undefined)

		await expect(
			service.update({ ...SAVED, activeConnector: "phlpost" }, { userId: "admin-1" })
		).rejects.toThrow(/Unknown tracking connector/)
		expect(settings.updateTrackingConnectorSettings).not.toHaveBeenCalled()
	})
})
