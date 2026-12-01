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
		expect(validateAuditRange({ ...EMPTY_AUDIT_FILTERS, from: "2026-11-30", to: "2026-11-01" })).not.toBeNull()
	})

	it("accepts an equal or ordered range, or a partial one", () => {
		expect(validateAuditRange({ ...EMPTY_AUDIT_FILTERS, from: "2026-11-01", to: "2026-11-01" })).toBeNull()
		expect(validateAuditRange({ ...EMPTY_AUDIT_FILTERS, from: "2026-11-01" })).toBeNull()
	})
})
