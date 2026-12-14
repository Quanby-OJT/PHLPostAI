import { describe, expect, it } from "vitest"

import { canDownload, datasetNames, formatBytes, isInFlight } from "./export-status"

const NOW = new Date("2026-12-02T03:00:00Z")

describe("export status helpers", () => {
	it("treats queued and building bundles as in flight", () => {
		expect(isInFlight({ status: "queued" })).toBe(true)
		expect(isInFlight({ status: "building" })).toBe(true)
		expect(isInFlight({ status: "ready" })).toBe(false)
	})

	it("offers a download only for a ready bundle inside its period", () => {
		const future = new Date("2026-12-09T03:00:00Z")
		expect(canDownload({ status: "ready", expiresAt: future }, NOW)).toBe(true)
		expect(canDownload({ status: "ready", expiresAt: NOW }, NOW)).toBe(false)
		expect(canDownload({ status: "expired", expiresAt: future }, NOW)).toBe(false)
		expect(canDownload({ status: "failed", expiresAt: null }, NOW)).toBe(false)
	})

	it("names data sets with their labels and formats sizes", () => {
		expect(datasetNames(["audit"])).toBe("Audit log")
		expect(datasetNames(["unknown-set"])).toBe("unknown-set")
		expect(formatBytes(null)).toBe("—")
		expect(formatBytes(512)).toBe("512 B")
		expect(formatBytes(2048)).toBe("2.0 KB")
	})
})

describe("expiresIn", () => {
	const now = new Date("2026-12-12T00:00:00Z")
	it("describes how long a file stays available", async () => {
		const { expiresIn } = await import("./export-status")
		expect(expiresIn(null, now)).toBeNull()
		expect(expiresIn("2026-12-11T00:00:00Z", now)).toBe("expired")
		expect(expiresIn("2026-12-12T10:00:00Z", now)).toBe("today")
		expect(expiresIn("2026-12-19T00:00:00Z", now)).toBe("in 7 days")
	})
})
