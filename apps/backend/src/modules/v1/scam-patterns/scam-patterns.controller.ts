import { Controller, Header, Req } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"
import type { Request } from "express"

import { v1 } from "@/config/api-versions.config"
import { RequirePermissions } from "@/shared/decorators/require-permissions.decorator"
import { StrictThrottle } from "@/shared/decorators/strict-throttle.decorator"

import { toORPCError } from "../corpus/rag-gateway.service"
import { ScamPatternsService } from "./scam-patterns.service"

@Controller()
export class ScamPatternsController {
	constructor(private readonly patterns: ScamPatternsService) {}

	@RequirePermissions("scam.reports.validate")
	@Header("Cache-Control", "no-store")
	@Implement(v1.scamPatterns.list)
	async list() {
		return implement(v1.scamPatterns.list).handler(({ input }) => this.patterns.list(input))
	}

	@RequirePermissions("scam.reports.validate")
	@StrictThrottle()
	@Implement(v1.scamPatterns.create)
	async create(@Session() session: UserSession, @Req() request: Request) {
		return implement(v1.scamPatterns.create).handler(({ input }) =>
			this.patterns
				.create(input.reportId, {
					principal: session.user.id,
					permissions: [],
					correlationId: request.header("x-request-id") ?? crypto.randomUUID(),
					actorType: "user",
				})
				.catch(toORPCError)
		)
	}

	@RequirePermissions("scam.reports.validate")
	@StrictThrottle()
	@Implement(v1.scamPatterns.setActivation)
	async setActivation(@Session() session: UserSession) {
		return implement(v1.scamPatterns.setActivation).handler(({ input }) =>
			this.patterns.setActivation(input, session.user.id).catch(toORPCError)
		)
	}
}
