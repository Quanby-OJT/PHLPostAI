import { EXPORT_DATASET_LABELS, type ExportBundle, type ExportBundleStatus } from "@repo/contracts"

const STATUS_LABELS: Record<ExportBundleStatus, string> = {
	queued: "Queued",
	building: "Building",
	ready: "Ready",
	failed: "Failed",
	expired: "Expired",
}

export function exportStatusLabel(status: ExportBundleStatus): string {
	return STATUS_LABELS[status]
}

/** A bundle the background job has not finished with yet. The list polls while any is in flight. */
export function isInFlight(bundle: Pick<ExportBundle, "status">): boolean {
	return bundle.status === "queued" || bundle.status === "building"
}

export function canDownload(
	bundle: Pick<ExportBundle, "status" | "expiresAt">,
	now: Date
): boolean {
	return (
		bundle.status === "ready" &&
		bundle.expiresAt !== null &&
		new Date(bundle.expiresAt).getTime() > now.getTime()
	)
}

export function datasetNames(datasets: readonly string[]): string {
	return datasets
		.map(dataset =>
			dataset in EXPORT_DATASET_LABELS
				? EXPORT_DATASET_LABELS[dataset as keyof typeof EXPORT_DATASET_LABELS]
				: dataset
		)
		.join(", ")
}

export function formatBytes(bytes: number | null): string {
	if (bytes === null) return "—"
	if (bytes < 1024) return `${bytes} B`
	if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
	return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

/** Short plain-language note shown under each data set (ADM-6). */
export const DATASET_DESCRIPTIONS: Record<string, string> = {
	knowledge: "Every article with its version history.",
	rates: "Current and past postal rate tables.",
	settings: "Assistant settings and the prompts it uses.",
	conversations: "Chats and messages, already masked as stored.",
	events: "Usage events recorded during conversations.",
	scam: "Customer submissions, assessments and published reports.",
	audit: "Who did what and when across the system.",
}

/** "in 5 days", "tomorrow", "today" or "expired", for the Available until column. */
export function expiresIn(expiresAt: Date | string | null, now: Date): string | null {
	if (expiresAt === null) return null
	const ms = new Date(expiresAt).getTime() - now.getTime()
	if (ms <= 0) return "expired"
	const days = Math.ceil(ms / (24 * 60 * 60 * 1000))
	if (days <= 1) return "today"
	return `in ${days} days`
}

/** File format each data set is written in inside the bundle. */
export const DATASET_FORMATS: Record<string, string> = {
	knowledge: "Markdown + JSON Lines",
	rates: "JSON Lines",
	settings: "JSON + JSON Lines",
	conversations: "JSON Lines",
	events: "JSON Lines",
	scam: "JSON Lines",
	audit: "JSON Lines",
}

/** "Dec 12" and "9:38 PM" in Manila time for the two-line date cells. */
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
