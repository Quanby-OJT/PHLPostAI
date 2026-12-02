import { Module } from "@nestjs/common"

import { IntegrationLogService } from "./integration-log.service"

/** TRK-3 creates `integration_log`; tracking and escalation connectors import this module. */
@Module({
	providers: [IntegrationLogService],
	exports: [IntegrationLogService],
})
export class IntegrationLogModule {}
