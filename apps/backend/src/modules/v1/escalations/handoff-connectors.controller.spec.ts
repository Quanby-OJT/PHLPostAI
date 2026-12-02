import { REQUIRED_PERMISSIONS_KEY } from "@/shared/decorators/require-permissions.decorator"

import { HandoffConnectorsController } from "./handoff-connectors.controller"

jest.mock("@thallesp/nestjs-better-auth", () => ({ Session: () => () => undefined }))
jest.mock("./handoff-connectors.service", () => ({ HandoffConnectorsService: class {} }))

describe("HandoffConnectorsController permissions", () => {
	it.each(["list", "update", "test"] as const)(
		"requires connector management permission for %s",
		method => {
			expect(
				Reflect.getMetadata(REQUIRED_PERMISSIONS_KEY, HandoffConnectorsController.prototype[method])
			).toEqual(["escalations.connectors.manage"])
		}
	)
})
