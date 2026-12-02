import { REQUIRED_PERMISSIONS_KEY } from "@/shared/decorators/require-permissions.decorator"

import { TrackingConnectorsController } from "./tracking-connectors.controller"

jest.mock("@orpc/nest", () => ({ Implement: () => () => undefined }))
jest.mock("@orpc/server", () => ({
	implement: jest.fn(() => ({ handler: jest.fn() })),
	ORPCError: class ORPCError extends Error {},
}))
jest.mock("@/config/api-versions.config", () => ({
	v1: { tracking: { connectors: { overview: {}, update: {} } } },
}))
jest.mock("@thallesp/nestjs-better-auth", () => ({ Session: () => () => undefined }))
jest.mock("./tracking-connectors.service", () => ({
	TrackingConnectorsService: class TrackingConnectorsService {},
}))

describe("TrackingConnectorsController (TRK-3)", () => {
	it.each(["overview", "update"] as const)(
		"AC5: %s requires tracking.connectors.manage, so the RbacGuard answers 403 and audits",
		method => {
			expect(
				Reflect.getMetadata(
					REQUIRED_PERMISSIONS_KEY,
					TrackingConnectorsController.prototype[method]
				)
			).toEqual(["tracking.connectors.manage"])
		}
	)
})
