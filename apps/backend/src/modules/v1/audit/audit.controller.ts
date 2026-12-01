import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { v1 } from "@/config/api-versions.config"
import { RequirePermissions } from "@/shared/decorators/require-permissions.decorator"

import { AuditLogService } from "./audit-log.service"

/**
 * Audit search and export (ADM-4). Export requires both audit.log.view and
 * audit.log.export (TICKETS ADM-4 technical notes). RbacGuard fails closed and
 * writes the `rbac.denied` Audit Entry for a caller without a permission (403).
 */
@Controller()
export class AuditController {
	constructor(private readonly auditLogService: AuditLogService) {}

	@RequirePermissions("audit.log.view")
	@Implement(v1.audit.entries.search)
	async search() {
		return implement(v1.audit.entries.search).handler(async ({ input }) => {
			return this.auditLogService.search(input)
		})
	}

	@RequirePermissions("audit.log.view", "audit.log.export")
	@Implement(v1.audit.entries.export)
	async export(@Session() session: UserSession) {
		return implement(v1.audit.entries.export).handler(async ({ input }) => {
			return this.auditLogService.export(input, session.user.id)
		})
	}
}
