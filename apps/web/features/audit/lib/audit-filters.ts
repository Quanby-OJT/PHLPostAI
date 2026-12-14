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
	if (form.from && form.to && form.from > form.to)
		return "The From date must be on or before the To date."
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
		chips.push({
			key: "outcome",
			label: form.outcome === "denied" ? "Denied or refused" : "Recorded",
		})
	}
	if (form.from || form.to) {
		chips.push({ key: "range", label: `${form.from || "…"} to ${form.to || "…"}` })
	}
	return chips
}

export function removeAuditChip(
	form: AuditFilterForm,
	key: AuditFilterChip["key"]
): AuditFilterForm {
	if (key === "range") return { ...form, from: "", to: "" }
	return { ...form, [key]: "" }
}

/** "Dec 12" and "3:42 PM" in Manila time, for the two-line When cell. */
export function formatDayTime(value: Date | string): { day: string; time: string } {
	const date = new Date(value)
	return {
		day: date.toLocaleDateString("en-US", {
			timeZone: "Asia/Manila",
			month: "short",
			day: "numeric",
		}),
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

interface JsonLine {
	text: string
	/** Where the line sits in the document, so equal text in another place is not a match. */
	path: string
	/** "leaf" lines carry a value; "open" and "close" lines are the brackets of an object or array. */
	kind: "leaf" | "open" | "close"
	/** The JSON of a leaf value, or the container type ("{" or "[") for its brackets. */
	value: string
}

/** Pretty-prints like JSON.stringify(value, null, 2) and records each line's path in the document. */
function jsonLines(value: unknown): JsonLine[] {
	if (value === undefined) return [{ text: "—", path: "[]", kind: "leaf", value: "—" }]
	const out: JsonLine[] = []
	const walk = (
		node: unknown,
		path: (string | number)[],
		indent: string,
		label: string,
		comma: string
	) => {
		const key = JSON.stringify(path)
		if (node !== null && typeof node === "object") {
			const isArray = Array.isArray(node)
			const entries: [string | number, unknown][] = isArray
				? node.map((item, index) => [index, item])
				: Object.entries(node as Record<string, unknown>)
			const [open, close] = isArray ? ["[", "]"] : ["{", "}"]
			if (entries.length === 0) {
				out.push({
					text: `${indent}${label}${open}${close}${comma}`,
					path: key,
					kind: "leaf",
					value: open + close,
				})
				return
			}
			out.push({ text: `${indent}${label}${open}`, path: key, kind: "open", value: open })
			entries.forEach(([childKey, child], index) => {
				const childLabel = isArray ? "" : `${JSON.stringify(childKey)}: `
				walk(
					child,
					[...path, childKey],
					`${indent}  `,
					childLabel,
					index < entries.length - 1 ? "," : ""
				)
			})
			out.push({ text: `${indent}${close}${comma}`, path: key, kind: "close", value: open })
			return
		}
		out.push({
			text: `${indent}${label}${JSON.stringify(node) ?? "null"}${comma}`,
			path: key,
			kind: "leaf",
			value: JSON.stringify(node) ?? "null",
		})
	}
	walk(value, [], "", "", "")
	return out
}

/**
 * Pretty-printed JSON lines, each flagged when its own entry differs from the other side.
 * Lines are matched by their path, not by their text, so `"days": 30` under one key is not
 * treated as unchanged because the same text appears under another key.
 */
export function diffLines(
	before: unknown,
	after: unknown
): { before: { text: string; changed: boolean }[]; after: { text: string; changed: boolean }[] } {
	const b = jsonLines(before)
	const a = jsonLines(after)
	const flag = (lines: JsonLine[], other: JsonLine[]) => {
		const otherByPath = new Map<string, JsonLine>()
		for (const line of other) if (line.kind !== "close") otherByPath.set(line.path, line)
		return lines.map(line => {
			const match = otherByPath.get(line.path)
			// A bracket line is unchanged when the other side has the same kind of container there.
			const changed =
				!match || match.value !== line.value || (line.kind === "leaf") !== (match.kind === "leaf")
			return { text: line.text, changed }
		})
	}
	return { before: flag(b, a), after: flag(a, b) }
}
