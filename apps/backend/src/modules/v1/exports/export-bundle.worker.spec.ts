import { buildExportBundle } from "./export-bundle.builder"
import { BUILD_FAILED_CODE, ExportBundleWorker } from "./export-bundle.worker"
import { ExportReadError } from "./export-datasets"

jest.mock("@repo/contracts", () => ({ EXPORT_BUNDLE_LIST_LIMIT: 50 }))
jest.mock("@orpc/server", () => ({ ORPCError: class ORPCError extends Error {} }))
jest.mock("@/common/database/database.client", () => ({ db: {} }))
jest.mock("@/config/env.config", () => ({ env: { EXPORT_RETENTION_DAYS: 7 } }))
jest.mock("@/common/audit/audit.service", () => ({ AuditService: class AuditService {} }))
jest.mock("./export-bundle.builder", () => ({ buildExportBundle: jest.fn() }))

const bundle = {
	id: "3f2c1b8a-9d4e-4f6a-8b7c-1234567890ab",
	scope: { datasets: ["audit"] },
	status: "building",
}

describe("ExportBundleWorker", () => {
	it("records a build failure with a code only, never the error message", async () => {
		const exportsService = {
			claimNext: jest.fn().mockResolvedValueOnce(bundle).mockResolvedValue(null),
			markFailed: jest.fn().mockResolvedValue(undefined),
			markReady: jest.fn(),
		}
		;(buildExportBundle as jest.Mock).mockRejectedValue(
			Object.assign(new Error("connection string postgres://user:secret@db"), { name: "PgError" })
		)
		const worker = new ExportBundleWorker(exportsService as never, {} as never)

		await worker.drain()

		expect(exportsService.markReady).not.toHaveBeenCalled()
		expect(exportsService.markFailed).toHaveBeenCalledWith(
			bundle.id,
			BUILD_FAILED_CODE,
			expect.any(Date)
		)
		const recorded = JSON.stringify(exportsService.markFailed.mock.calls)
		expect(recorded).not.toContain("secret")
	})

	it("marks a bundle ready with the archive checksum and row counts", async () => {
		const exportsService = {
			claimNext: jest.fn().mockResolvedValueOnce(bundle).mockResolvedValue(null),
			markFailed: jest.fn(),
			markReady: jest.fn().mockResolvedValue(undefined),
		}
		const result = {
			fileRef: "x.tar.gz",
			checksum: "ab",
			byteSize: 10,
			rowCounts: { audit_log: 2 },
		}
		;(buildExportBundle as jest.Mock).mockResolvedValue(result)
		const worker = new ExportBundleWorker(exportsService as never, {} as never)

		await worker.drain()

		expect(exportsService.markReady).toHaveBeenCalledWith(bundle.id, result, expect.any(Date))
		expect(exportsService.markFailed).not.toHaveBeenCalled()
	})

	it("records a blocked table as TABLE_NOT_READABLE, not as a generic failure", async () => {
		const exportsService = {
			claimNext: jest.fn().mockResolvedValueOnce(bundle).mockResolvedValue(null),
			markFailed: jest.fn().mockResolvedValue(undefined),
			markReady: jest.fn(),
		}
		;(buildExportBundle as jest.Mock).mockRejectedValue(new ExportReadError("scam_patterns"))
		const worker = new ExportBundleWorker(exportsService as never, {} as never)

		await worker.drain()

		expect(exportsService.markFailed).toHaveBeenCalledWith(
			bundle.id,
			"TABLE_NOT_READABLE",
			expect.any(Date)
		)
	})
})
