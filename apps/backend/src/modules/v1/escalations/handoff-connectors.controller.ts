import { BadRequestException, Body, Controller, Get, Param, Post, Put } from "@nestjs/common"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"
import { z } from "zod"

import { RequirePermissions } from "@/shared/decorators/require-permissions.decorator"
import { StrictThrottle } from "@/shared/decorators/strict-throttle.decorator"

import { HandoffConnectorsService } from "./handoff-connectors.service"

const ConnectorCodeSchema = z.enum(["webhook", "email"])

/** ESC-4 settings and delivery probes. The RBAC guard audits denied calls. */
@Controller()
export class HandoffConnectorsController {
	constructor(private readonly service: HandoffConnectorsService) {}

	@Get("v1/escalations/connectors")
	@RequirePermissions("escalations.connectors.manage")
	list() {
		return this.service.list()
	}

	@Put("v1/escalations/connectors/:code")
	@StrictThrottle()
	@RequirePermissions("escalations.connectors.manage")
	async update(
		@Param("code") rawCode: string,
		@Body() body: unknown,
		@Session() session: UserSession
	) {
		const code = ConnectorCodeSchema.safeParse(rawCode)
		if (!code.success) throw new BadRequestException("Connector must be webhook or email")
		return this.service.update(code.data, body, session.user.id)
	}

	@Post("v1/escalations/connectors/:code/test")
	@StrictThrottle()
	@RequirePermissions("escalations.connectors.manage")
	test(@Param("code") rawCode: string, @Session() session: UserSession) {
		const code = ConnectorCodeSchema.safeParse(rawCode)
		if (!code.success) throw new BadRequestException("Connector must be webhook or email")
		return this.service.test(code.data, session.user.id)
	}
}
