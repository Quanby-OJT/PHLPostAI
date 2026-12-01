import { z } from "zod"

/**
 * Audit search and export (ADM-4). Read-only over `audit_log`, which is
 * append-only at the database (trigger `audit_log_no_update_delete`).
 *
 * `outcome` is not stored on the row. It is derived from the action name:
 * actions ending in `.denied`, `_refused`, `.refused` or `_failed` are
 * "denied" (refusals and failures); every other action is "recorded".
 */

export const AUDIT_OUTCOMES = ["recorded", "denied"] as const

export const AUDIT_EXPORT_FORMATS = ["csv", "json"] as const

/** Maximum rows in one export. Larger results must be narrowed by filter. */
export const AUDIT_EXPORT_ROW_LIMIT = 10_000

const CalendarDateSchema = z
	.string()
	.regex(/^\d{4}-\d{2}-\d{2}$/, "Use a YYYY-MM-DD date")
	.refine(value => !Number.isNaN(Date.parse(`${value}T00:00:00Z`)), "Enter a real date")

export const AuditSearchSchema = z.object({
	/** Actor id (contains). */
	actor: z.string().trim().min(1).max(128).optional(),
	/** Action name (prefix), e.g. `users.` or `rbac.denied`. */
	action: z.string().trim().min(1).max(128).optional(),
	/** Target: matches the resource type or the resource id (contains). */
	target: z.string().trim().min(1).max(128).optional(),
	outcome: z.enum(AUDIT_OUTCOMES).optional(),
	/** Inclusive Asia/Manila calendar day (DOMAIN-MODEL: reports use Asia/Manila). */
	from: CalendarDateSchema.optional(),
	to: CalendarDateSchema.optional(),
	page: z.number().int().min(1).default(1),
	pageSize: z.number().int().min(1).max(100).default(25),
})

export const AuditEntrySchema = z.object({
	id: z.string(),
	createdAt: z.coerce.date(),
	actorId: z.string().nullable(),
	actorType: z.string(),
	action: z.string(),
	resourceType: z.string(),
	resourceId: z.string().nullable(),
	outcome: z.enum(AUDIT_OUTCOMES),
	before: z.unknown().nullable(),
	after: z.unknown().nullable(),
})

export const AuditPageSchema = z.object({
	rows: z.array(AuditEntrySchema),
	total: z.number().int(),
	page: z.number().int(),
	pageSize: z.number().int(),
})

export const AuditExportRequestSchema = AuditSearchSchema.omit({
	page: true,
	pageSize: true,
}).extend({
	format: z.enum(AUDIT_EXPORT_FORMATS),
})

export const AuditExportSchema = z.object({
	filename: z.string(),
	contentType: z.string(),
	/** The file body. UTF-8 text for both CSV and JSON. */
	content: z.string(),
	rowCount: z.number().int(),
})

export type AuditSearch = z.infer<typeof AuditSearchSchema>
export type AuditEntry = z.infer<typeof AuditEntrySchema>
export type AuditPage = z.infer<typeof AuditPageSchema>
export type AuditExportRequest = z.infer<typeof AuditExportRequestSchema>
export type AuditExport = z.infer<typeof AuditExportSchema>
