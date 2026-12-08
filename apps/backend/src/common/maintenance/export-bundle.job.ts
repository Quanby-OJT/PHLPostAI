import { Injectable, Logger } from "@nestjs/common"
import { Cron } from "@nestjs/schedule"

import { ExportBundleWorker } from "@/modules/v1/exports/export-bundle.worker"
import { ExportsService } from "@/modules/v1/exports/exports.service"

/**
 * Export bundle housekeeping (ADM-6). Every two minutes it requeues abandoned builds and
 * starts the queue, which also picks up requests made on another instance. Hourly it
 * removes the files of bundles past their period (the request rows stay), and aborts S3
 * uploads that a crash left incomplete.
 */
@Injectable()
export class ExportBundleJob {
	private readonly logger = new Logger(ExportBundleJob.name)

	constructor(
		private readonly exportsService: ExportsService,
		private readonly worker: ExportBundleWorker
	) {}

	@Cron("*/2 * * * *", { name: "export-bundle-queue" })
	async runQueue(): Promise<void> {
		try {
			const requeued = await this.exportsService.requeueStale(new Date())
			if (requeued > 0) this.logger.warn(`Requeued ${requeued} stalled export bundle(s)`)
		} catch (error) {
			this.logger.error(
				"Export queue sweep failed",
				error instanceof Error ? error.name : undefined
			)
		}
		this.worker.kick()
	}

	@Cron("20 * * * *", { name: "export-bundle-expiry" })
	async runExpiry(): Promise<void> {
		try {
			const expired = await this.exportsService.expireDue(new Date())
			if (expired > 0) this.logger.log(`Expired ${expired} export bundle(s)`)
		} catch (error) {
			this.logger.error(
				"Export expiry sweep failed",
				error instanceof Error ? error.name : undefined
			)
		}
		try {
			const aborted = await this.exportsService.abortStaleUploads(new Date())
			if (aborted > 0) this.logger.warn(`Aborted ${aborted} incomplete export upload(s)`)
		} catch (error) {
			this.logger.error(
				"Incomplete upload sweep failed",
				error instanceof Error ? error.name : undefined
			)
		}
	}
}
