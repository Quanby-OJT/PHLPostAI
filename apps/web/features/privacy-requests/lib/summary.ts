import type { PrivacyRequestKind, PrivacyRequestResult } from "@repo/contracts"

/**
 * One line of counts for the table. A deletion names what was anonymized and what was left
 * in place; an access request stores its conversation count as the files it produced.
 */
export function describeResult(
	result: PrivacyRequestResult | null,
	kind: PrivacyRequestKind = "delete"
): string {
	if (result === null) return "—"
	if (kind === "access") return `${result.conversations} conversation(s) in the export`
	const parts = [
		`${result.conversations} conversation(s) unlinked`,
		`${result.scamSubmissions} scam submission(s)`,
		`${result.escalationContacts} contact(s) cleared`,
	]
	if (result.openConversations > 0) parts.push(`${result.openConversations} open, left in place`)
	if (result.heldConversations > 0)
		parts.push(`${result.heldConversations} on legal hold, left in place`)
	return parts.join(" · ")
}

export const KIND_LABELS = {
	access: "Access (export)",
	delete: "Deletion",
} as const

export const STATUS_LABELS = {
	received: "Received",
	fulfilled: "Fulfilled",
	rejected: "Rejected",
} as const

export interface ResultChip {
	label: string
	/** "warn" marks data that was deliberately left in place. */
	tone: "default" | "warn"
}

/** The same counts as describeResult, as chips for the request list (ADM-7). */
export function resultChips(
	result: PrivacyRequestResult | null,
	kind: PrivacyRequestKind = "delete"
): ResultChip[] {
	if (result === null) return []
	if (kind === "access") {
		return [{ label: `${result.conversations} conversation(s) in the export`, tone: "default" }]
	}
	const chips: ResultChip[] = [
		{ label: `${result.conversations} conversation(s) unlinked`, tone: "default" },
		{ label: `${result.scamSubmissions} scam submission(s)`, tone: "default" },
		{ label: `${result.escalationContacts} contact(s) cleared`, tone: "default" },
	]
	if (result.openConversations > 0) {
		chips.push({ label: `${result.openConversations} open, left in place`, tone: "warn" })
	}
	if (result.heldConversations > 0) {
		chips.push({ label: `${result.heldConversations} on legal hold, left in place`, tone: "warn" })
	}
	return chips
}
