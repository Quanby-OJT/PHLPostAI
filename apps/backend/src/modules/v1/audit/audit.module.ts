import { Module } from "@nestjs/common"

import { AuditLogService } from "./audit-log.service"
import { AuditController } from "./audit.controller"

/** AuditService is global (common/audit), so it is not imported here. */
@Module({
	controllers: [AuditController],
	providers: [AuditLogService],
})
export class AuditLogModule {}
