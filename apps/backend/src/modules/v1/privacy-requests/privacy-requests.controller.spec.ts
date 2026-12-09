import { ForbiddenException, type ExecutionContext } from "@nestjs/common"
import { Reflector } from "@nestjs/core"

import type { AuditService } from "@/common/audit/audit.service"
import type { RbacService } from "@/common/rbac/rbac.service"
import { REQUIRED_PERMISSIONS_KEY } from "@/shared/decorators/require-permissions.decorator"
import { RbacGuard } from "@/shared/guards/rbac.guard"

import { PrivacyRequestsController } from "./privacy-requests.controller"

jest.mock("@repo/contracts", () =>
	jest.requireActual(
		"../../../../../../packages/contracts/src/modules/v1/privacy/privacy-requests.schema.ts"
	)
)

jest.mock("@orpc/nest", () => ({
	Implement: () => () => undefined,
}))

jest.mock("@orpc/server", () => ({
	implement: jest.fn(() => ({ handler: jest.fn() })),
	ORPCError: class ORPCError extends Error {},
}))

jest.mock("@/config/api-versions.config", () => ({
	v1: {
		privacy: { requests: { create: {}, list: {}, lookup: {} } },
	},
}))

jest.mock("@/config/env.config", () => ({
	env: { NODE_ENV: "test" },
}))

jest.mock("@/common/database/database.client", () => ({ db: {} }))

// RbacGuard pulls in ESM-only better-auth; the denial path here never reaches it.
jest.mock("better-auth/node", () => ({ fromNodeHeaders: jest.fn() }))
jest.mock("@thallesp/nestjs-better-auth", () => ({ Session: () => () => undefined }))
jest.mock("@repo/auth", () => ({ getAuth: jest.fn() }))
jest.mock("@/common/rbac/rbac.service", () => ({ RbacService: class RbacService {} }))
jest.mock("./privacy-requests.service", () => ({
	PrivacyRequestsService: class PrivacyRequestsService {},
}))

const PERMISSION = "privacy.requests.manage"

describe("PrivacyRequestsController (ADM-7)", () => {
	const handlers = ["create", "list", "lookup", "fulfilAccess", "fulfilDeletion"] as const

	it.each(handlers)("requires privacy.requests.manage on %s", method => {
		const required = Reflect.getMetadata(
			REQUIRED_PERMISSIONS_KEY,
			PrivacyRequestsController.prototype[method]
		)
		expect(required).toEqual([PERMISSION])
	})

	describe("denied callers (AC: 403 and audited)", () => {
		let guard: RbacGuard
		let writeAudit: jest.Mock

		beforeEach(() => {
			writeAudit = jest.fn().mockResolvedValue(undefined)
			const rbacService = {
				hasAllPermissions: jest.fn().mockResolvedValue(false),
				getMissingPermissions: jest.fn().mockResolvedValue([PERMISSION]),
			}
			guard = new RbacGuard(
				new Reflector(),
				rbacService as unknown as RbacService,
				{ writeAudit } as unknown as AuditService,
				{ authenticate: jest.fn(), touch: jest.fn() } as never
			)
		})

		it.each(handlers)("returns 403 on %s and writes rbac.denied", async method => {
			const context = {
				getHandler: () => PrivacyRequestsController.prototype[method],
				getClass: () => PrivacyRequestsController,
				switchToHttp: () => ({
					getRequest: () => ({
						headers: {},
						method: "POST",
						originalUrl: "/v1/privacy/requests",
						session: { user: { id: "staff-no-privacy" } },
					}),
				}),
			} as unknown as ExecutionContext

			await expect(guard.canActivate(context)).rejects.toBeInstanceOf(ForbiddenException)
			expect(writeAudit).toHaveBeenCalledWith(
				expect.objectContaining({ actorId: "staff-no-privacy", action: "rbac.denied" })
			)
		})
	})
})
