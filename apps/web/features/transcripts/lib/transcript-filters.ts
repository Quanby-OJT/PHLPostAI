import type { TranscriptSearch } from "@repo/contracts"

/** Raw form state for the transcript search. Empty strings mean "not set". */
export interface TranscriptFilterForm {
	from: string
	to: string
	category: string
	language: string
	outcome: string
	reference: string
}

export const EMPTY_TRANSCRIPT_FILTERS: TranscriptFilterForm = {
	from: "",
	to: "",
	category: "",
	language: "",
	outcome: "",
	reference: "",
}

export const TRANSCRIPT_PAGE_SIZE = 25

/**
 * Builds the search request. Only set filters are sent, so the API applies
 * exactly what the reviewer chose. Returns an error message for an invalid
 * date range instead of a request.
 */
export function toTranscriptSearch(
	form: TranscriptFilterForm,
	page: number
): { ok: true; input: TranscriptSearch } | { ok: false; error: string } {
	if (form.from && form.to && form.from > form.to) {
		return { ok: false, error: "The start date must be on or before the end date." }
	}
	const input: TranscriptSearch = { page, pageSize: TRANSCRIPT_PAGE_SIZE }
	if (form.from) input.from = form.from
	if (form.to) input.to = form.to
	if (form.category.trim()) input.category = form.category.trim()
	if (form.language) input.language = form.language as TranscriptSearch["language"]
	if (form.outcome) input.outcome = form.outcome as TranscriptSearch["outcome"]
	if (form.reference.trim()) input.reference = form.reference.trim()
	return { ok: true, input }
}

export function formatConfidence(value: number | null): string {
	return value === null ? "Not recorded" : `${Math.round(value * 100)}%`
}

export function shortId(value: string): string {
	return value.length > 12 ? `${value.slice(0, 8)}…${value.slice(-4)}` : value
}

/** Outcomes in the order a reviewer thinks about them, with plain-language labels (ADM-3). */
export const OUTCOME_LABELS: Record<string, string> = {
	ai_active: "AI answering",
	resolved_by_ai: "Resolved by AI",
	escalation_requested: "Escalation requested",
	agent_active: "With an agent",
	resolved_by_agent: "Resolved by agent",
	contact_captured: "Contact captured",
	abandoned: "Abandoned",
}

export const LANGUAGE_LABELS: Record<string, string> = {
	en: "English",
	fil: "Filipino",
	ceb: "Cebuano",
	ilo: "Ilocano",
	unsupported: "Unsupported",
}

export function outcomeLabel(code: string): string {
	return OUTCOME_LABELS[code] ?? code
}

export function languageLabel(code: string | null): string {
	return code ? (LANGUAGE_LABELS[code] ?? code) : "—"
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

/** Number of filters the reviewer has set; the date range counts once. */
export function countActiveFilters(form: TranscriptFilterForm): number {
	return [
		form.from || form.to,
		form.category.trim(),
		form.language,
		form.outcome,
		form.reference.trim(),
	].filter(Boolean).length
}

/** Tailwind colour for the dot beside an outcome badge. */
export function outcomeDotClass(code: string): string {
	switch (code) {
		case "resolved_by_ai":
		case "resolved_by_agent":
			return "bg-green-600"
		case "escalation_requested":
			return "bg-amber-500"
		case "ai_active":
			return "bg-blue-600"
		case "agent_active":
		case "contact_captured":
			return "bg-violet-600"
		default:
			return "bg-zinc-500"
	}
}

const MANILA = "Asia/Manila"

/** "Dec 12" and "3:42 PM" in Manila time, for the two-line When cell. */
export function formatDayTime(value: Date | string): { day: string; time: string } {
	const date = new Date(value)
	return {
		day: date.toLocaleDateString("en-US", { timeZone: MANILA, month: "short", day: "numeric" }),
		time: date.toLocaleTimeString("en-US", {
			timeZone: MANILA,
			hour: "numeric",
			minute: "2-digit",
		}),
	}
}

export interface TranscriptChip {
	key: keyof TranscriptFilterForm | "range"
	label: string
}

export function activeTranscriptChips(form: TranscriptFilterForm): TranscriptChip[] {
	const chips: TranscriptChip[] = []
	if (form.reference.trim())
		chips.push({ key: "reference", label: `Reference: ${form.reference.trim()}` })
	if (form.from || form.to)
		chips.push({ key: "range", label: `${form.from || "…"} to ${form.to || "…"}` })
	if (form.category.trim())
		chips.push({ key: "category", label: `Category: ${form.category.trim()}` })
	if (form.language)
		chips.push({ key: "language", label: `Language: ${languageLabel(form.language)}` })
	if (form.outcome) chips.push({ key: "outcome", label: `Outcome: ${outcomeLabel(form.outcome)}` })
	return chips
}

export function removeTranscriptChip(
	form: TranscriptFilterForm,
	key: TranscriptChip["key"]
): TranscriptFilterForm {
	if (key === "range") return { ...form, from: "", to: "" }
	return { ...form, [key]: "" }
}
