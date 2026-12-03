import { Module } from "@nestjs/common"

import { IntegrationLogModule } from "@/common/integration-log/integration-log.module"

import { HandoffConnectorsController } from "./handoff-connectors.controller"
import { HandoffConnectorsService } from "./handoff-connectors.service"

@Module({
	imports: [IntegrationLogModule],
	controllers: [HandoffConnectorsController],
	providers: [HandoffConnectorsService],
	exports: [HandoffConnectorsService],
})
export class HandoffConnectorsModule {}
