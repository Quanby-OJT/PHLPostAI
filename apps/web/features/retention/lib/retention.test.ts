import { describe, expect, it } from "vitest"

import type { RetentionSettings } from "@repo/contracts"

import { classChanged, countChanges, cutoffDate, heldCounts, parseDays } from "./retention"

const saved: RetentionSettings = {
	conversations: { days: 90, action: "anonymize" },
	scam_submissions: { days: null, action: "anonymize" },
	escalation_contacts: { days: 365, action: "delete" },
}

describe("parseDays", () => {
	it("treats an empty field as off", () => {
		expect(parseDays("  ")).toBeNull()
	})
	it("accepts whole days within range", () => {
		expect(parseDays("90")).toBe(90)
		expect(parseDays("3650")).toBe(3650)
	})
	it("rejects zero, decimals, text and values above ten years", () => {
		for (const bad of ["0", "1.5", "abc", "3651", "-3"]) expect(parseDays(bad)).toBeUndefined()
	})
})

describe("countChanges", () => {
	it("counts only classes whose period or action differ", () => {
		expect(countChanges(saved, saved)).toBe(0)
		const draft = { ...saved, scam_submissions: { days: 30, action: "delete" as const } }
		expect(countChanges(saved, draft)).toBe(1)
		expect(classChanged(saved, draft, "scam_submissions")).toBe(true)
		expect(classChanged(saved, draft, "conversations")).toBe(false)
	})
})

describe("cutoffDate", () => {
	it("returns the Manila calendar date that many days back", () => {
		const now = new Date("2026-12-12T00:00:00Z")
		expect(cutoffDate(30, now)).toBe("Nov 12, 2026")
	})
})

describe("heldCounts", () => {
	it("counts conversations from the conversations row only", () => {
		// One held conversation with one held scam submission is one conversation, not two.
		expect(
			heldCounts([
				{ class: "conversations", held: 1 },
				{ class: "scam_submissions", held: 1 },
				{ class: "escalation_contacts", held: 0 },
			])
		).toEqual({ conversations: 1, related: 1 })
	})
	it("reports related items alone when no conversation is past its period", () => {
		expect(heldCounts([{ class: "scam_submissions", held: 2 }])).toEqual({
			conversations: 0,
			related: 2,
		})
	})
})
