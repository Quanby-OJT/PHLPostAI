import { RetentionSettingsSchema, type RetentionSettings } from "@repo/contracts"

/** `assistant_settings` key holding the per-class periods (DOMAIN-MODEL, ADM-5). */
export const RETENTION_SETTINGS_KEY = "retention_periods"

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
 * Reads the stored value. Anything that does not match the schema is treated as an
 * unset period, so a corrupt row can only make the job do less, never more.
 */
export function parseRetentionSettings(value: unknown): RetentionSettings {
	const parsed = RetentionSettingsSchema.safeParse(value)
	return parsed.success ? parsed.data : DEFAULT_RETENTION_SETTINGS
}

/** Items created before this instant are past their period. */
export function retentionCutoff(periodDays: number, now: Date): Date {
	return new Date(now.getTime() - periodDays * DAY_MS)
}
