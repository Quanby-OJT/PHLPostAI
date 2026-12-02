import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { v1 } from "@/config/api-versions.config"
import { RequirePermissions } from "@/shared/decorators/require-permissions.decorator"
import { StrictThrottle } from "@/shared/decorators/strict-throttle.decorator"

import { TrackingConnectorsService } from "./tracking-connectors.service"

/** TRK-3. The RbacGuard answers 403 and audits the denial for a caller without the key. */
@Controller()
export class TrackingConnectorsController {
	constructor(private readonly service: TrackingConnectorsService) {}

	@RequirePermissions("tracking.connectors.manage")
	@Implement(v1.tracking.connectors.overview)
	async overview() {
		return implement(v1.tracking.connectors.overview).handler(async () => this.service.overview())
	}

	@StrictThrottle()
	@RequirePermissions("tracking.connectors.manage")
	@Implement(v1.tracking.connectors.update)
	async update(@Session() session: UserSession) {
		return implement(v1.tracking.connectors.update).handler(async ({ input }) =>
			this.service.update(input, { userId: session.user.id })
		)
	}
}
