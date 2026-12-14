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

/** yyyy-mm-dd for a calendar date picked in the browser (no time zone shift). */
export function toIsoDate(date: Date): string {
	const month = String(date.getMonth() + 1).padStart(2, "0")
	const day = String(date.getDate()).padStart(2, "0")
	return `${date.getFullYear()}-${month}-${day}`
}

export function fromIsoDate(value: string): Date | undefined {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined
	const [year, month, day] = value.split("-").map(Number)
	return new Date(year as number, (month as number) - 1, day as number)
}

/** Today's date in Manila as yyyy-mm-dd, minus `daysBack` days. */
export function manilaDate(daysBack = 0, now: Date = new Date()): string {
	const shifted = new Date(now.getTime() - daysBack * 24 * 60 * 60 * 1000)
	return shifted.toLocaleDateString("en-CA", { timeZone: "Asia/Manila" })
}

export interface AuditFilterChip {
	key: keyof AuditFilterForm | "range"
	label: string
}

/** One removable chip per filter in use; the date range is a single chip. */
export function activeAuditChips(form: AuditFilterForm): AuditFilterChip[] {
	const chips: AuditFilterChip[] = []
	if (form.actor.trim()) chips.push({ key: "actor", label: `Actor: ${form.actor.trim()}` })
	if (form.action.trim()) chips.push({ key: "action", label: `Action: ${form.action.trim()}` })
	if (form.target.trim()) chips.push({ key: "target", label: `Target: ${form.target.trim()}` })
	if (form.outcome) {
		chips.push({ key: "outcome", label: form.outcome === "denied" ? "Denied or refused" : "Recorded" })
	}
	if (form.from || form.to) {
		chips.push({ key: "range", label: `${form.from || "…"} to ${form.to || "…"}` })
	}
	return chips
}

export function removeAuditChip(form: AuditFilterForm, key: AuditFilterChip["key"]): AuditFilterForm {
	if (key === "range") return { ...form, from: "", to: "" }
	return { ...form, [key]: "" }
}

/** "Dec 12" and "3:42 PM" in Manila time, for the two-line When cell. */
export function formatDayTime(value: Date | string): { day: string; time: string } {
	const date = new Date(value)
	return {
		day: date.toLocaleDateString("en-US", { timeZone: "Asia/Manila", month: "short", day: "numeric" }),
		time: date.toLocaleTimeString("en-US", {
			timeZone: "Asia/Manila",
			hour: "numeric",
			minute: "2-digit",
		}),
	}
}

export function shortId(value: string): string {
	return value.length > 14 ? `${value.slice(0, 8)}…${value.slice(-4)}` : value
}

/** Pretty-printed JSON lines, each flagged when it is missing from the other side. */
export function diffLines(
	before: unknown,
	after: unknown
): { before: { text: string; changed: boolean }[]; after: { text: string; changed: boolean }[] } {
	const lines = (value: unknown) => (JSON.stringify(value, null, 2) ?? "—").split("\n")
	const b = lines(before)
	const a = lines(after)
	return {
		before: b.map(text => ({ text, changed: !a.includes(text) })),
		after: a.map(text => ({ text, changed: !b.includes(text) })),
	}
}
