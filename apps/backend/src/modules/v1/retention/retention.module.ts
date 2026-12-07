import { Module } from "@nestjs/common"

import { AuditModule } from "@/common/audit/audit.module"
import { RbacModule } from "@/common/rbac/rbac.module"
import { AssistantModule } from "@/modules/v1/assistant/assistant.module"

import { RetentionController } from "./retention.controller"
import { RetentionRepository } from "./retention.repository"
import { RetentionService } from "./retention.service"

@Module({
	imports: [RbacModule, AuditModule, AssistantModule],
	controllers: [RetentionController],
	providers: [RetentionRepository, RetentionService],
	exports: [RetentionService],
})
export class RetentionModule {}
