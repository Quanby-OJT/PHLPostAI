import { Module } from "@nestjs/common"

import { AuditModule } from "@/common/audit/audit.module"
import { RbacModule } from "@/common/rbac/rbac.module"
import { AssistantModule } from "@/modules/v1/assistant/assistant.module"
import { CustomerModule } from "@/modules/v1/customer/customer.module"

import { MonitoringController } from "./monitoring.controller"
import { MonitoringService } from "./monitoring.service"

@Module({
	imports: [AuditModule, RbacModule, AssistantModule, CustomerModule],
	controllers: [MonitoringController],
	providers: [MonitoringService],
})
export class MonitoringModule {}
