import { Module } from "@nestjs/common"

import { AssistantModule } from "../assistant/assistant.module"
import { RagGatewayService } from "../corpus/rag-gateway.service"
import { ScamPatternsController } from "./scam-patterns.controller"
import { ScamPatternsService } from "./scam-patterns.service"

@Module({
	imports: [AssistantModule],
	controllers: [ScamPatternsController],
	providers: [RagGatewayService, ScamPatternsService],
	exports: [ScamPatternsService],
})
export class ScamPatternsModule {}
