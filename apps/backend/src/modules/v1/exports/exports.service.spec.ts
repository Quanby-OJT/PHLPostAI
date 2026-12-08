import { decideDownload, toExportBundle } from "./exports.service"

jest.mock("@repo/contracts", () => ({ EXPORT_BUNDLE_LIST_LIMIT: 50 }))
jest.mock("@orpc/server", () => ({ ORPCError: class ORPCError extends Error {} }))
jest.mock("@/common/database/database.client", () => ({ db: {} }))
jest.mock("@/config/env.config", () => ({ env: { EXPORT_RETENTION_DAYS: 7 } }))
jest.mock("@/common/audit/audit.service", () => ({ AuditService: class AuditService {} }))

const NOW = new Date("2026-12-02T03:00:00Z")
const LATER = new Date("2026-12-09T03:00:00Z")

function row(overrides: Partial<Parameters<typeof decideDownload>[0]["row"] & object> = {}) {
	return {
		status: "ready" as const,
		expiresAt: LATER,
		fileRef: "3f2c1b8a-9d4e-4f6a-8b7c-1234567890ab.tar.gz",
		...overrides,
	}
}

describe("decideDownload (ADM-6 expiry rule)", () => {
	it("serves a ready bundle inside its period", () => {
		expect(decideDownload({ row: row(), now: NOW, fileExists: true })).toEqual({ kind: "ready" })
	})

	it("returns gone once the expiry period has passed, and the file is no longer served", () => {
		expect(decideDownload({ row: row({ expiresAt: NOW }), now: NOW, fileExists: true })).toEqual({
			kind: "gone",
		})
		expect(
			decideDownload({
				row: row({ expiresAt: new Date("2026-11-30T00:00:00Z") }),
				now: NOW,
				fileExists: true,
			})
		).toEqual({ kind: "gone" })
	})

	it("returns gone when the file is missing from storage", () => {
		expect(decideDownload({ row: row(), now: NOW, fileExists: false })).toEqual({ kind: "gone" })
	})

	it("returns gone for a bundle already marked expired, whatever the file says", () => {
		expect(
			decideDownload({ row: row({ status: "expired", fileRef: null }), now: NOW, fileExists: true })
		).toEqual({
			kind: "gone",
		})
	})

	it("reports a bundle that is not ready yet, and an unknown bundle", () => {
		expect(
			decideDownload({ row: row({ status: "building" }), now: NOW, fileExists: false })
		).toEqual({
			kind: "not_ready",
			status: "building",
		})
		expect(decideDownload({ row: null, now: NOW, fileExists: false })).toEqual({
			kind: "not_found",
		})
	})
})

describe("toExportBundle", () => {
	it("maps the row and keeps the checksum after expiry", () => {
		const bundle = toExportBundle({
			id: "3f2c1b8a-9d4e-4f6a-8b7c-1234567890ab",
			scope: { datasets: ["knowledge", "audit"] },
			status: "expired",
			fileRef: null,
			checksum: "ab".repeat(32),
			byteSize: 1234,
			requestedBy: "staff-1",
			error: null,
			completedAt: NOW,
			expiresAt: LATER,
			createdAt: NOW,
			updatedAt: NOW,
		} as never)
		expect(bundle).toMatchObject({
			status: "expired",
			datasets: ["knowledge", "audit"],
			checksum: "ab".repeat(32),
			byteSize: 1234,
		})
	})
})
