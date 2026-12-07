import { ForbiddenException, type ExecutionContext } from "@nestjs/common"
import { Reflector } from "@nestjs/core"

import type { AuditService } from "@/common/audit/audit.service"
import type { RbacService } from "@/common/rbac/rbac.service"
import { REQUIRED_PERMISSIONS_KEY } from "@/shared/decorators/require-permissions.decorator"
import { RbacGuard } from "@/shared/guards/rbac.guard"

import { RetentionController } from "./retention.controller"

jest.mock("@orpc/nest", () => ({
	Implement: () => () => undefined,
}))

jest.mock("@orpc/server", () => ({
	implement: jest.fn(() => ({ handler: jest.fn() })),
}))

jest.mock("@/config/api-versions.config", () => ({
	v1: {
		retention: { settings: { get: {}, update: {} }, preview: {} },
		conversations: { legalHold: { update: {} } },
	},
}))

jest.mock("@/config/env.config", () => ({
	env: { NODE_ENV: "test" },
}))

jest.mock("@/common/database/database.client", () => ({ db: {} }))
jest.mock("@/common/database/retention-database.client", () => ({
	retentionDb: {},
	retentionUsesOwnRole: false,
}))

// RbacGuard pulls in ESM-only better-auth; the denial path here never reaches it.
jest.mock("better-auth/node", () => ({ fromNodeHeaders: jest.fn() }))
jest.mock("@thallesp/nestjs-better-auth", () => ({ Session: () => () => undefined }))
jest.mock("@repo/auth", () => ({ getAuth: jest.fn() }))
jest.mock("@/common/rbac/rbac.service", () => ({ RbacService: class RbacService {} }))
jest.mock("./retention.service", () => ({ RetentionService: class RetentionService {} }))

const PERMISSION = "settings.retention.manage"

describe("RetentionController", () => {
	const handlers = ["getSettings", "updateSettings", "preview", "updateLegalHold"] as const

	it.each(handlers)("requires %s to hold settings.retention.manage", method => {
		const required = Reflect.getMetadata(
			REQUIRED_PERMISSIONS_KEY,
			RetentionController.prototype[method]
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
				getHandler: () => RetentionController.prototype[method],
				getClass: () => RetentionController,
				switchToHttp: () => ({
					getRequest: () => ({
						headers: {},
						method: "GET",
						originalUrl: "/v1/retention/settings",
						session: { user: { id: "staff-no-retention" } },
					}),
				}),
			} as unknown as ExecutionContext

			await expect(guard.canActivate(context)).rejects.toBeInstanceOf(ForbiddenException)
			expect(writeAudit).toHaveBeenCalledWith(
				expect.objectContaining({ actorId: "staff-no-retention", action: "rbac.denied" })
			)
		})
	})
})
