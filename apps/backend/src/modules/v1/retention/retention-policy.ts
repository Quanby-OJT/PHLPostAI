import { RetentionSettingsSchema, type RetentionSettings } from "@repo/contracts"

/**
 * Assistant Setting keys for retention (DOMAIN-MODEL, "Assistant Setting keys").
 * One period key per data class; the action keys exist for the two classes that can be deleted.
 * Conversations are anonymized only, so they have no action key.
 */
export const RETENTION_KEYS = {
	conversationsDays: "retention.conversations_days",
	scamSubmissionsDays: "retention.scam_submissions_days",
	scamSubmissionsAction: "retention.scam_submissions_action",
	escalationContactsDays: "retention.escalation_contacts_days",
	escalationContactsAction: "retention.escalation_contacts_action",
} as const

export const RETENTION_KEY_LIST: readonly string[] = Object.values(RETENTION_KEYS)

/**
 * Conversation states that count as closed (DOMAIN-MODEL 5.1). Open chats are never
 * anonymized or deleted by the retention job, however old they are.
 */
export const CLOSED_CONVERSATION_STATUSES = [
	"resolved_by_ai",
	"resolved_by_agent",
	"contact_captured",
	"abandoned",
] as const

/** Default: every class has no period, so a run removes nothing until PHLPost sets one (PRD open item 5). */
export const DEFAULT_RETENTION_SETTINGS: RetentionSettings = {
	conversations: { days: null, action: "anonymize" },
	scam_submissions: { days: null, action: "anonymize" },
	escalation_contacts: { days: null, action: "anonymize" },
}

/** Rows per transaction. Bounds the lock time and the work done between audits. */
export const RETENTION_BATCH_SIZE = 200

/** Batches per run. A run that hits this stops and is audited as partial; the next day continues. */
export const RETENTION_MAX_BATCHES_PER_RUN = 500

/** How many held Conversation ids a preview or audit entry lists. */
export const RETENTION_HELD_LIST_LIMIT = 500

const DAY_MS = 24 * 60 * 60 * 1000

/**
 * Builds the settings from the stored keys. Anything that does not match the schema is
 * treated as unset, so a corrupt key can only make the job do less, never more.
 */
export function settingsFromKeyValues(values: Record<string, unknown>): RetentionSettings {
	const parsed = RetentionSettingsSchema.safeParse({
		conversations: {
			days: values[RETENTION_KEYS.conversationsDays] ?? null,
			action: "anonymize",
		},
		scam_submissions: {
			days: values[RETENTION_KEYS.scamSubmissionsDays] ?? null,
			action: values[RETENTION_KEYS.scamSubmissionsAction] ?? "anonymize",
		},
		escalation_contacts: {
			days: values[RETENTION_KEYS.escalationContactsDays] ?? null,
			action: values[RETENTION_KEYS.escalationContactsAction] ?? "anonymize",
		},
	})
	return parsed.success ? parsed.data : DEFAULT_RETENTION_SETTINGS
}

/** The key/value pairs to store for a settings object. */
export function keyValuesFromSettings(
	settings: RetentionSettings
): Array<{ key: string; value: unknown }> {
	return [
		{ key: RETENTION_KEYS.conversationsDays, value: settings.conversations.days },
		{ key: RETENTION_KEYS.scamSubmissionsDays, value: settings.scam_submissions.days },
		{ key: RETENTION_KEYS.scamSubmissionsAction, value: settings.scam_submissions.action },
		{ key: RETENTION_KEYS.escalationContactsDays, value: settings.escalation_contacts.days },
		{ key: RETENTION_KEYS.escalationContactsAction, value: settings.escalation_contacts.action },
	]
}

/** Items created before this instant are past their period. */
export function retentionCutoff(periodDays: number, now: Date): Date {
	return new Date(now.getTime() - periodDays * DAY_MS)
}
