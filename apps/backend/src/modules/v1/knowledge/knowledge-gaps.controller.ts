import { Controller, Req } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"
import type { Request } from "express"

import { RbacService } from "@/common/rbac/rbac.service"
import { v1 } from "@/config/api-versions.config"
import { RequirePermissions } from "@/shared/decorators/require-permissions.decorator"
import { StrictThrottle } from "@/shared/decorators/strict-throttle.decorator"

import { KnowledgeGapsService } from "./knowledge-gaps.service"
import type { KnowledgeActor } from "./knowledge.service"

type RequestWithId = Request & { id?: string | number }

/**
 * Knowledge gaps (KB-3). Every route requires `knowledge.gaps.view`; starting a draft
 * also requires `knowledge.articles.manage`. The RbacGuard answers 403 and audits the denial.
 */
@Controller()
export class KnowledgeGapsController {
	constructor(
		private readonly service: KnowledgeGapsService,
		private readonly rbacService: RbacService
	) {}

	private async actor(session: UserSession, request: RequestWithId): Promise<KnowledgeActor> {
		const access = await this.rbacService.getUserAccess(session.user.id)
		return {
			userId: session.user.id,
			permissions: access.permissions,
			requestId: String(request.id ?? crypto.randomUUID()),
		}
	}

	@RequirePermissions("knowledge.gaps.view")
	@Implement(v1.knowledge.gaps.list)
	async list() {
		return implement(v1.knowledge.gaps.list).handler(async () => this.service.list())
	}

	@StrictThrottle()
	@RequirePermissions("knowledge.gaps.view")
	@Implement(v1.knowledge.gaps.rebuild)
	async rebuild(@Session() session: UserSession, @Req() request: RequestWithId) {
		return implement(v1.knowledge.gaps.rebuild).handler(async () =>
			this.service.rebuild(await this.actor(session, request))
		)
	}

	@StrictThrottle()
	@RequirePermissions("knowledge.gaps.view", "knowledge.articles.manage")
	@Implement(v1.knowledge.gaps.draft)
	async draft(@Session() session: UserSession, @Req() request: RequestWithId) {
		return implement(v1.knowledge.gaps.draft).handler(async ({ input }) =>
			this.service.draft(input.id, await this.actor(session, request))
		)
	}
}
