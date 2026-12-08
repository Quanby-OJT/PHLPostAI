import { Inject, Injectable, Logger } from "@nestjs/common"
import { mkdtemp } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import type { ExportDataset } from "@repo/contracts"

import { buildExportBundle } from "./export-bundle.builder"
import { ExportReadError } from "./export-datasets"
import { EXPORT_STORAGE, type ExportStorage } from "./export-storage"
import { ExportsService, type BundleRow } from "./exports.service"

/** Code recorded on a failed bundle. The underlying error is logged by name only, never its message or data. */
export const BUILD_FAILED_CODE = "BUILD_FAILED"

function errorName(error: unknown): string | undefined {
	return error instanceof Error ? error.name : undefined
}

/**
 * Builds queued Export Bundles in the background (ADM-6). One build runs at a time per
 * instance; the claim in ExportsService.claimNext keeps two instances off the same bundle.
 */
@Injectable()
export class ExportBundleWorker {
	private readonly logger = new Logger(ExportBundleWorker.name)
	private running: Promise<void> | null = null

	constructor(
		private readonly exportsService: ExportsService,
		@Inject(EXPORT_STORAGE) private readonly storage: ExportStorage
	) {}

	/** Starts the queue if it is idle. Returns at once; the build runs in the background. */
	kick(): void {
		if (this.running !== null) return
		this.running = this.drain().finally(() => {
			this.running = null
		})
	}

	/** Builds bundles until the queue is empty. Resolves once there is nothing left to claim. */
	async drain(): Promise<void> {
		for (;;) {
			let bundle: BundleRow | null
			try {
				bundle = await this.exportsService.claimNext()
			} catch (error) {
				this.logger.error("Export queue claim failed", errorName(error))
				return
			}
			if (bundle === null) return
			await this.build(bundle)
		}
	}

	private async build(bundle: BundleRow): Promise<void> {
		try {
			const workDir = await mkdtemp(join(tmpdir(), "phlpost-export-"))
			const result = await buildExportBundle({
				bundleId: bundle.id,
				datasets: (bundle.scope?.datasets ?? []) as ExportDataset[],
				storage: this.storage,
				workDir,
				now: new Date(),
			})
			await this.exportsService.markReady(bundle.id, result, new Date())
			this.logger.log(
				`Export bundle ready: ${Object.keys(result.rowCounts).length} table(s), ${result.byteSize} bytes`
			)
		} catch (error) {
			// Name the failure: a blocked table is logged by name, never by its rows.
			const code = error instanceof ExportReadError ? error.code : BUILD_FAILED_CODE
			const detail = error instanceof ExportReadError ? error.table : errorName(error)
			this.logger.error(`Export bundle build failed (${code})`, detail)
			try {
				await this.exportsService.markFailed(bundle.id, code, new Date())
			} catch (markError) {
				this.logger.error("Could not record export failure", errorName(markError))
			}
		}
	}
}
