import { z } from "zod"

/**
 * Retention and anonymization (ADM-5, Flow G). Names follow DOMAIN-MODEL.md:
 * each period is an Assistant Setting key `retention.<data_class>_days` (and the
 * `_action` keys for scam submissions and escalation contacts), and
 * the legal-hold flag is `conversations.legal_hold`.
 *
 * A period of `null` means the class is not configured: a run leaves it alone.
 * Defaults are empty, so nothing is removed until PHLPost sets a period (PRD open item 5).
 */

/** Data classes with a retention period (DOMAIN-MODEL: the tables named here). */
export const RETENTION_CLASSES = [
	"conversations",
	"scam_submissions",
	"escalation_contacts",
] as const

export type RetentionClass = (typeof RETENTION_CLASSES)[number]

/** Actions per class. A Conversation cannot be deleted: its Interaction Events must survive for analytics (DOMAIN-MODEL). */
export const RETENTION_ACTIONS = ["anonymize", "delete"] as const
export type RetentionAction = (typeof RETENTION_ACTIONS)[number]

/** Ten years is the longest period this build accepts; it is a sanity bound, not a policy. */
export const RETENTION_MAX_DAYS = 3650

const PeriodDaysSchema = z.number().int().min(1).max(RETENTION_MAX_DAYS).nullable()

export const RetentionSettingsSchema = z.object({
	conversations: z.object({
		days: PeriodDaysSchema,
		action: z.literal("anonymize"),
	}),
	scam_submissions: z.object({
		days: PeriodDaysSchema,
		action: z.enum(["anonymize", "delete"]),
	}),
	escalation_contacts: z.object({
		days: PeriodDaysSchema,
		action: z.enum(["anonymize", "delete"]),
	}),
})

export type RetentionSettings = z.infer<typeof RetentionSettingsSchema>

export const UpdateRetentionSettingsRequestSchema = RetentionSettingsSchema

export const RetentionClassPreviewSchema = z.object({
	class: z.enum(RETENTION_CLASSES),
	action: z.enum(RETENTION_ACTIONS),
	periodDays: z.number().int().nullable(),
	cutoff: z.coerce.date().nullable(),
	/** Items the next run would remove (held items excluded). */
	wouldRemove: z.number().int(),
	/** Stored screenshots among those items (scam_submissions only; they go with their submission). */
	images: z.number().int(),
	/** Oldest and newest creation dates among the items that would be removed. */
	from: z.coerce.date().nullable(),
	to: z.coerce.date().nullable(),
	/** Items past their period that a legal hold keeps. */
	held: z.number().int(),
})

export const RetentionPreviewSchema = z.object({
	generatedAt: z.coerce.date(),
	classes: z.array(RetentionClassPreviewSchema),
	/** Conversations under legal hold that are past the Conversation period (capped). */
	heldConversationIds: z.array(z.string().uuid()),
	heldConversationIdsTruncated: z.boolean(),
})

export type RetentionPreview = z.infer<typeof RetentionPreviewSchema>

export const LegalHoldRequestSchema = z.object({
	id: z.string().uuid(),
	held: z.boolean(),
})

export const LegalHoldResponseSchema = z.object({
	id: z.string().uuid(),
	legalHold: z.boolean(),
})
