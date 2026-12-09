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
