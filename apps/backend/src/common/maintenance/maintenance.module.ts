import { Module } from "@nestjs/common"
import { ScheduleModule } from "@nestjs/schedule"

import { RetentionModule } from "@/modules/v1/retention/retention.module"

import { ExpiryCleanupService } from "./expiry-cleanup.service"
import { RetentionRunJob } from "./retention-run.job"

/**
 * Scheduled housekeeping.
 *
 * Owns the single cron registration. The expired-`verifications` sweep
 * belongs in {@link ExpiryCleanupService}, not in a second scheduler.
 */
@Module({
	imports: [ScheduleModule.forRoot(), RetentionModule],
	providers: [ExpiryCleanupService, RetentionRunJob],
	exports: [ExpiryCleanupService],
})
export class MaintenanceModule {}
