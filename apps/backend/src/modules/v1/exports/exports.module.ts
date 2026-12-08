import { Module } from "@nestjs/common"

import { AuditModule } from "@/common/audit/audit.module"
import { RbacModule } from "@/common/rbac/rbac.module"
import { env } from "@/config/env.config"

import { ExportBundleWorker } from "./export-bundle.worker"
import { createExportStorage, EXPORT_STORAGE } from "./export-storage"
import { ExportsController } from "./exports.controller"
import { ExportsService } from "./exports.service"

/**
 * Privacy exports (ADM-6). The background job that builds queued bundles and expires old
 * ones lives in MaintenanceModule, which imports this module.
 */
@Module({
	imports: [RbacModule, AuditModule],
	controllers: [ExportsController],
	providers: [
		ExportsService,
		ExportBundleWorker,
		{
			provide: EXPORT_STORAGE,
			useFactory: () => createExportStorage(env),
		},
	],
	exports: [ExportsService, ExportBundleWorker],
})
export class ExportsModule {}
