import type { AuditEntry, AuditExportRequest } from "@repo/contracts"

/**
 * Pure audit helpers (ADM-4). No runtime imports: the database client and the
 * contracts runtime are kept out so these can be unit-tested directly.
 */

/** Row shape read from audit_log (bigserial id as number). */
export interface AuditRow {
	id: number
	actorId: string | null
	actorType: string
	action: string
	resourceType: string
	resourceId: string | null
	before: unknown
	after: unknown
	createdAt: Date
}

/**
 * Actions that record a refusal, denial or failure. The `audit_log` table
 * has no outcome column, so the outcome is derived from the action name.
 */
export const DENIED_ACTION_PATTERN = "(\\.denied|_refused|\\.refused|_failed)$"

export const CSV_COLUMNS = [
	"id",
	"createdAt",
	"actorId",
	"actorType",
	"action",
	"resourceType",
	"resourceId",
	"outcome",
	"before",
	"after",
] as const

/** Escape LIKE wildcards so user text matches literally. */
export function escapeLike(value: string): string {
	return value.replace(/[\\%_]/g, match => `\\${match}`)
}

/**
 * Outcome of one Audit Entry (ADM-4). The stored `after.outcome` wins when it is
 * set (the RBAC guard writes `denied` with the IP address). Otherwise an action
 * ending in a denial or refusal suffix is `denied`. Everything else is `recorded`.
 */
export function deriveOutcome(action: string, after: unknown): AuditEntry["outcome"] {
	const stated = after && typeof after === "object" ? (after as { outcome?: unknown }).outcome : undefined
	if (stated !== undefined && stated !== null) return stated === "denied" ? "denied" : "recorded"
	return new RegExp(DENIED_ACTION_PATTERN).test(action) ? "denied" : "recorded"
}

export function toAuditEntry(row: AuditRow): AuditEntry {
	const outcome = deriveOutcome(row.action, row.after)
	return {
		id: String(row.id),
		createdAt: row.createdAt,
		actorId: row.actorId,
		actorType: row.actorType,
		action: row.action,
		resourceType: row.resourceType,
		resourceId: row.resourceId,
		outcome,
		before: row.before ?? null,
		after: row.after ?? null,
	}
}

export function serializableFilters(request: AuditExportRequest): Record<string, string> {
	const out: Record<string, string> = {}
	for (const key of ["actor", "action", "target", "outcome", "from", "to"] as const) {
		const value = request[key]
		if (value) out[key] = value
	}
	return out
}

export function toJson(entries: AuditEntry[]): string {
	return JSON.stringify(entries, null, 2)
}

/**
 * RFC 4180 CSV. Cells beginning with = + - @ TAB or CR are prefixed with an apostrophe
 * so a spreadsheet does not run audit text (which can contain user input) as
 * a formula.
 */
export function toCsv(entries: AuditEntry[]): string {
	const escape = (value: unknown): string => {
		if (value === null || value === undefined) return ""
		let text = value instanceof Date ? value.toISOString() : typeof value === "object" ? JSON.stringify(value) : String(value)
		if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`
		return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
	}
	const lines = [CSV_COLUMNS.join(",")]
	for (const entry of entries) {
		lines.push(CSV_COLUMNS.map(column => escape(entry[column])).join(","))
	}
	return `${lines.join("\r\n")}\r\n`
}
