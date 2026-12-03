import { Module } from "@nestjs/common"

import { AuditModule } from "@/common/audit/audit.module"
import { RbacModule } from "@/common/rbac/rbac.module"

import { RetentionController } from "./retention.controller"
import { RetentionRepository } from "./retention.repository"
import { RetentionService } from "./retention.service"

@Module({
	imports: [RbacModule, AuditModule],
	controllers: [RetentionController],
	providers: [RetentionRepository, RetentionService],
	exports: [RetentionService],
})
export class RetentionModule {}
