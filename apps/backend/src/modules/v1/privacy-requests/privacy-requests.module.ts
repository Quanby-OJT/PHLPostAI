import { Module } from "@nestjs/common"

import { AuditModule } from "@/common/audit/audit.module"
import { RbacModule } from "@/common/rbac/rbac.module"
import { AssistantModule } from "@/modules/v1/assistant/assistant.module"

import { PrivacyRequestsController } from "./privacy-requests.controller"
import { PrivacyRequestsRepository } from "./privacy-requests.repository"
import { PrivacyRequestsService } from "./privacy-requests.service"
import { SessionAnonymizerService } from "./session-anonymizer.service"
import { SessionDataExportService } from "./session-data-export.service"
import { SessionReferenceService } from "./session-reference.service"

/**
 * Access and deletion requests and the Session Reference (ADM-7). The reference and
 * the export are exported so the customer routes (CustomerModule) can issue a
 * reference and let a customer download their own data.
 */
@Module({
	imports: [RbacModule, AuditModule, AssistantModule],
	controllers: [PrivacyRequestsController],
	providers: [
		PrivacyRequestsRepository,
		PrivacyRequestsService,
		SessionReferenceService,
		SessionDataExportService,
		SessionAnonymizerService,
	],
	exports: [SessionReferenceService, SessionDataExportService],
})
export class PrivacyRequestsModule {}
