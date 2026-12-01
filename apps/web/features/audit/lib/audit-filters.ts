import type { AuditSearch } from "@repo/contracts"

export const AUDIT_PAGE_SIZE = 25

export interface AuditFilterForm {
	actor: string
	action: string
	target: string
	outcome: "" | "recorded" | "denied"
	from: string
	to: string
}

export const EMPTY_AUDIT_FILTERS: AuditFilterForm = {
	actor: "",
	action: "",
	target: "",
	outcome: "",
	from: "",
	to: "",
}

/** Trims text fields and drops empty ones, so the API only receives real filters. */
export function toAuditSearch(form: AuditFilterForm, page = 1): AuditSearch {
	const text = (value: string) => value.trim() || undefined
	return {
		actor: text(form.actor),
		action: text(form.action),
		target: text(form.target),
		outcome: form.outcome || undefined,
		from: text(form.from),
		to: text(form.to),
		page,
		pageSize: AUDIT_PAGE_SIZE,
	}
}

/** Returns an error message when the date range is inverted, otherwise null. */
export function validateAuditRange(form: AuditFilterForm): string | null {
	if (form.from && form.to && form.from > form.to) return "The From date must be on or before the To date."
	return null
}
