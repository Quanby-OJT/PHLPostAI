import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { v1 } from "@/config/api-versions.config"
import { RequirePermissions } from "@/shared/decorators/require-permissions.decorator"
import { StrictThrottle } from "@/shared/decorators/strict-throttle.decorator"

import { RetentionService } from "./retention.service"

/**
 * Retention settings, the dry-run preview and the legal hold (ADM-5). Every route
 * requires `settings.retention.manage`. RbacGuard fails closed and writes the
 * `rbac.denied` Audit Entry for a caller without it (403).
 */
@Controller()
export class RetentionController {
	constructor(private readonly retentionService: RetentionService) {}

	@RequirePermissions("settings.retention.manage")
	@Implement(v1.retention.settings.get)
	async getSettings() {
		return implement(v1.retention.settings.get).handler(async () =>
			this.retentionService.getSettings()
		)
	}

	@StrictThrottle()
	@RequirePermissions("settings.retention.manage")
	@Implement(v1.retention.settings.update)
	async updateSettings(@Session() session: UserSession) {
		return implement(v1.retention.settings.update).handler(async ({ input }) =>
			this.retentionService.updateSettings(input, { userId: session.user.id })
		)
	}

	@RequirePermissions("settings.retention.manage")
	@Implement(v1.retention.preview)
	async preview() {
		return implement(v1.retention.preview).handler(async () => this.retentionService.preview())
	}

	@StrictThrottle()
	@RequirePermissions("settings.retention.manage")
	@Implement(v1.conversations.legalHold.update)
	async updateLegalHold(@Session() session: UserSession) {
		return implement(v1.conversations.legalHold.update).handler(async ({ input }) =>
			this.retentionService.setLegalHold(input.id, input.held, { userId: session.user.id })
		)
	}
}
