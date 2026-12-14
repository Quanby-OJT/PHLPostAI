import type { RetentionClass, RetentionSettings } from "@repo/contracts"

export const RETENTION_QUICK_PICKS = [30, 90, 180, 365] as const

export const RETENTION_CLASS_INFO: Record<
	RetentionClass,
	{ label: string; description: string; actions: readonly ("anonymize" | "delete")[] }
> = {
	conversations: {
		label: "Conversations",
		description:
			"Customer chats. They are anonymized, never deleted, so usage statistics stay correct. Open conversations are never touched.",
		actions: ["anonymize"],
	},
	scam_submissions: {
		label: "Scam submissions",
		description: "Reports customers send in, including any screenshots they attached.",
		actions: ["anonymize", "delete"],
	},
	escalation_contacts: {
		label: "Escalation contacts",
		description: "Contact details customers leave when they ask for a human agent.",
		actions: ["anonymize", "delete"],
	},
}

export const RETENTION_CLASS_ORDER: readonly RetentionClass[] = [
	"conversations",
	"scam_submissions",
	"escalation_contacts",
]

/** Whole days between "today" and the cutoff, as a Manila calendar date. */
export function cutoffDate(days: number, now: Date = new Date()): string {
	const cutoff = new Date(now.getTime() - days * 24 * 60 * 60 * 1000)
	return cutoff.toLocaleDateString("en-PH", {
		timeZone: "Asia/Manila",
		year: "numeric",
		month: "short",
		day: "numeric",
	})
}

/** Parses the days field. Empty means "off" (null); anything invalid returns undefined. */
export function parseDays(raw: string): number | null | undefined {
	const text = raw.trim()
	if (text === "") return null
	if (!/^\d+$/.test(text)) return undefined
	const value = Number(text)
	return value >= 1 && value <= 3650 ? value : undefined
}

export function countChanges(saved: RetentionSettings, draft: RetentionSettings): number {
	return RETENTION_CLASS_ORDER.filter(
		key => saved[key].days !== draft[key].days || saved[key].action !== draft[key].action
	).length
}

export function classChanged(
	saved: RetentionSettings,
	draft: RetentionSettings,
	key: RetentionClass
): boolean {
	return saved[key].days !== draft[key].days || saved[key].action !== draft[key].action
}

/**
 * Splits the preview's `held` figures. Only the conversations row counts conversations; the
 * other classes count scam submissions and contacts that belong to held conversations.
 */
export function heldCounts(classes: readonly { class: RetentionClass; held: number }[]): {
	conversations: number
	related: number
} {
	const conversations = classes.find(row => row.class === "conversations")?.held ?? 0
	const total = classes.reduce((sum, row) => sum + row.held, 0)
	return { conversations, related: total - conversations }
}
