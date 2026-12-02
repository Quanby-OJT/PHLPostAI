import { Module } from "@nestjs/common"

import { RbacModule } from "@/common/rbac/rbac.module"
import { RagGatewayService } from "@/modules/v1/corpus/rag-gateway.service"

import { KnowledgeGapsController } from "./knowledge-gaps.controller"
import { KnowledgeGapsRepository } from "./knowledge-gaps.repository"
import { KnowledgeGapsService } from "./knowledge-gaps.service"
import { KnowledgeController } from "./knowledge.controller"
import { KnowledgeRepository } from "./knowledge.repository"
import { KnowledgeService } from "./knowledge.service"

/** Knowledge base (KB-1) and knowledge gaps (KB-3). AuditService comes from the global AuditModule. */
@Module({
	imports: [RbacModule],
	controllers: [KnowledgeController, KnowledgeGapsController],
	providers: [
		KnowledgeService,
		KnowledgeRepository,
		KnowledgeGapsService,
		KnowledgeGapsRepository,
		RagGatewayService,
	],
	// CNV-1 resolves citations to article titles through this repository rather
	// than querying the knowledge tables itself (DOMAIN-MODEL §6 ownership).
	exports: [KnowledgeRepository],
})
export class KnowledgeModule {}
