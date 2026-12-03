import { Injectable, Logger, type OnApplicationBootstrap } from "@nestjs/common"
import { Cron } from "@nestjs/schedule"

import { retentionDb, retentionUsesOwnRole } from "@/common/database/retention-database.client"
import { runExclusively } from "@/modules/v1/retention/retention-lock"
import { RetentionService } from "@/modules/v1/retention/retention.service"

/**
 * Daily retention run (ADM-5, Flow G). Runs at 03:00 Asia/Manila. Only one app
 * instance runs it: the others find the cross-instance lock taken and skip. Every
 * removal re-checks its eligibility, so a run that is interrupted can be repeated.
 */
@Injectable()
export class RetentionRunJob implements OnApplicationBootstrap {
	private readonly logger = new Logger(RetentionRunJob.name)

	constructor(private readonly retentionService: RetentionService) {}

	onApplicationBootstrap(): void {
		if (!retentionUsesOwnRole) {
			this.logger.warn(
				"RETENTION_DATABASE_URL is not set: the retention job runs with the application database role, which is wider than its least-privilege role"
			)
		}
	}

	@Cron("0 3 * * *", { name: "retention-run", timeZone: "Asia/Manila" })
	async runDaily(): Promise<void> {
		try {
			const outcome = await runExclusively(retentionDb, () => this.retentionService.runOnce())
			if (!outcome.ran) {
				this.logger.warn("Retention run skipped: another instance holds the run lock")
				return
			}
			// Counts only. Ids and dates never go to the log.
			this.logger.log(
				`Retention run finished: ${outcome.value.classes
					.map(item => `${item.class}=${item.outcome}:${item.removed}`)
					.join(", ")}`
			)
		} catch (error) {
			this.logger.error("Retention run failed", error instanceof Error ? error.name : undefined)
		}
	}
}
