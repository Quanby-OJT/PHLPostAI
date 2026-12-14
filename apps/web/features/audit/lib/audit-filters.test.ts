import { describe, expect, it } from "vitest"

import {
	AUDIT_PAGE_SIZE,
	EMPTY_AUDIT_FILTERS,
	toAuditSearch,
	validateAuditRange,
} from "@/features/audit/lib/audit-filters"

describe("toAuditSearch", () => {
	it("drops empty fields and trims text so only real filters reach the API", () => {
		const search = toAuditSearch({ ...EMPTY_AUDIT_FILTERS, actor: "  user-1  ", action: "" })
		expect(search.actor).toBe("user-1")
		expect(search.action).toBeUndefined()
		expect(search.target).toBeUndefined()
		expect(search.outcome).toBeUndefined()
		expect(search.from).toBeUndefined()
	})

	it("uses the page size and page number", () => {
		const search = toAuditSearch(EMPTY_AUDIT_FILTERS, 3)
		expect(search.page).toBe(3)
		expect(search.pageSize).toBe(AUDIT_PAGE_SIZE)
	})

	it("passes the outcome through when chosen", () => {
		expect(toAuditSearch({ ...EMPTY_AUDIT_FILTERS, outcome: "denied" }).outcome).toBe("denied")
	})
})

describe("validateAuditRange", () => {
	it("rejects a From date after the To date", () => {
		expect(
			validateAuditRange({ ...EMPTY_AUDIT_FILTERS, from: "2026-11-30", to: "2026-11-01" })
		).not.toBeNull()
	})

	it("accepts an equal or ordered range, or a partial one", () => {
		expect(
			validateAuditRange({ ...EMPTY_AUDIT_FILTERS, from: "2026-11-01", to: "2026-11-01" })
		).toBeNull()
		expect(validateAuditRange({ ...EMPTY_AUDIT_FILTERS, from: "2026-11-01" })).toBeNull()
	})
})

describe("ADM-4 chips and dates", () => {
	it("makes one chip per filter and a single chip for the date range", async () => {
		const {
			activeAuditChips,
			removeAuditChip,
			EMPTY_AUDIT_FILTERS: empty,
		} = await import("./audit-filters")
		const form = {
			...empty,
			action: "users.",
			outcome: "denied" as const,
			from: "2026-11-01",
			to: "2026-11-05",
		}
		expect(activeAuditChips(form).map(chip => chip.key)).toEqual(["action", "outcome", "range"])
		expect(removeAuditChip(form, "range")).toMatchObject({ from: "", to: "", action: "users." })
	})

	it("reads today in Manila, not UTC", async () => {
		const { manilaDate } = await import("./audit-filters")
		// 20:00 UTC on the 11th is already the 12th in Manila.
		expect(manilaDate(0, new Date("2026-12-11T20:00:00Z"))).toBe("2026-12-12")
		expect(manilaDate(7, new Date("2026-12-11T20:00:00Z"))).toBe("2026-12-05")
	})
})

describe("diffLines", () => {
	it("flags only the lines that differ between before and after", async () => {
		const { diffLines } = await import("./audit-filters")
		const result = diffLines({ a: 1, on: true }, { a: 1, on: false })
		expect(result.before.filter(line => line.changed).map(line => line.text.trim())).toEqual([
			'"on": true',
		])
		expect(result.after.filter(line => line.changed).map(line => line.text.trim())).toEqual([
			'"on": false',
		])
	})

	it("matches lines by position, so equal text under another key does not hide a change", async () => {
		const { diffLines } = await import("./audit-filters")
		// The retention update from the audit log: only some values moved, but "days": 30 and
		// "action": "anonymize" also appear under other keys.
		const before = {
			conversations: { days: 90, action: "anonymize" },
			scam_submissions: { days: 30, action: "delete" },
			escalation_contacts: { days: 30, action: "anonymize" },
		}
		const after = {
			conversations: { days: 30, action: "anonymize" },
			scam_submissions: { days: 90, action: "anonymize" },
			escalation_contacts: { days: 180, action: "anonymize" },
		}
		const result = diffLines(before, after)
		const changed = (lines: { text: string; changed: boolean }[]) =>
			lines.filter(line => line.changed).map(line => line.text.trim())
		expect(changed(result.before)).toEqual([
			'"days": 90,',
			'"days": 30,',
			'"action": "delete"',
			'"days": 30,',
		])
		expect(changed(result.after)).toEqual([
			'"days": 30,',
			'"days": 90,',
			'"action": "anonymize"',
			'"days": 180,',
		])
	})

	it("flags added and removed keys and leaves brackets alone", async () => {
		const { diffLines } = await import("./audit-filters")
		const result = diffLines({ a: 1 }, { a: 1, b: [1, 2] })
		expect(result.before.every(line => !line.changed)).toBe(true)
		expect(result.after.filter(line => line.changed).map(line => line.text.trim())).toEqual([
			'"b": [',
			"1,",
			"2",
			"]",
		])
	})

	it("shows a dash for a missing side and flags the other side", async () => {
		const { diffLines } = await import("./audit-filters")
		const result = diffLines(undefined, { a: 1 })
		expect(result.before).toEqual([{ text: "—", changed: true }])
		expect(result.after.every(line => line.changed)).toBe(true)
	})
})
