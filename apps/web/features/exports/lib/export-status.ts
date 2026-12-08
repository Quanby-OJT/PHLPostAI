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
