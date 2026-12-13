import { describe, expect, it } from "vitest"

import { describeResult } from "./summary"

describe("describeResult (ADM-7)", () => {
	it("shows the counts, and names open and held conversations that were left in place", () => {
		expect(
			describeResult({
				conversations: 2,
				scamSubmissions: 1,
				escalationContacts: 0,
				openConversations: 1,
				heldConversations: 1,
			})
		).toBe(
			"2 conversation(s) unlinked · 1 scam submission(s) · 0 contact(s) cleared · 1 open, left in place · 1 on legal hold, left in place"
		)
	})

	it("omits the left-in-place parts when nothing was skipped", () => {
		expect(
			describeResult({
				conversations: 0,
				scamSubmissions: 0,
				escalationContacts: 0,
				openConversations: 0,
				heldConversations: 0,
			})
		).toBe("0 conversation(s) unlinked · 0 scam submission(s) · 0 contact(s) cleared")
	})

	it("shows a dash when there is no result yet", () => {
		expect(describeResult(null)).toBe("—")
	})

	it("labels an access result as the export, not as unlinked conversations", () => {
		expect(
			describeResult(
				{
					conversations: 3,
					scamSubmissions: 0,
					escalationContacts: 0,
					openConversations: 0,
					heldConversations: 0,
				},
				"access"
			)
		).toBe("3 conversation(s) in the export")
	})
})

describe("resultChips (ADM-7)", () => {
	it("marks conversations left in place as warnings", async () => {
		const { resultChips } = await import("./summary")
		const chips = resultChips({
			conversations: 2,
			scamSubmissions: 0,
			escalationContacts: 0,
			openConversations: 1,
			heldConversations: 3,
		})
		expect(chips.filter(chip => chip.tone === "warn").map(chip => chip.label)).toEqual([
			"1 open, left in place",
			"3 on legal hold, left in place",
		])
		expect(resultChips(null)).toEqual([])
	})
})
