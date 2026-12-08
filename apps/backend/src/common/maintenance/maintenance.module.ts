import { Module } from "@nestjs/common"
import { ScheduleModule } from "@nestjs/schedule"

import { ExportsModule } from "@/modules/v1/exports/exports.module"
import { RetentionModule } from "@/modules/v1/retention/retention.module"

import { ExpiryCleanupService } from "./expiry-cleanup.service"
import { ExportBundleJob } from "./export-bundle.job"
import { RetentionRunJob } from "./retention-run.job"

/**
 * Scheduled housekeeping.
 *
 * Owns the single cron registration. The expired-`verifications` sweep
 * belongs in {@link ExpiryCleanupService}, not in a second scheduler.
 */
@Module({
	imports: [ScheduleModule.forRoot(), RetentionModule, ExportsModule],
	providers: [ExpiryCleanupService, RetentionRunJob, ExportBundleJob],
	exports: [ExpiryCleanupService],
})
export class MaintenanceModule {}
