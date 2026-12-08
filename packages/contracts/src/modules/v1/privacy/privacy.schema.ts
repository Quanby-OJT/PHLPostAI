import { z } from "zod"

/**
 * Privacy exports (ADM-6, TS §3.4 and §4.20). Names follow DOMAIN-MODEL.md:
 * the bundle is an `export_bundles` row, and the data-set and table names below
 * are the ones the domain model lists.
 */

/** Data sets an Export Bundle can include. Each is written as JSON Lines, Markdown, or JSON, with a schema file. */
export const EXPORT_DATASETS = [
	"knowledge",
	"rates",
	"settings",
	"conversations",
	"events",
	"scam",
	"audit",
] as const

export type ExportDataset = (typeof EXPORT_DATASETS)[number]

export const EXPORT_DATASET_LABELS: Record<ExportDataset, string> = {
	knowledge: "Knowledge articles and versions",
	rates: "Postal rates",
	settings: "Assistant settings and prompts",
	conversations: "Conversations and messages (stored masked form)",
	events: "Interaction events",
	scam: "Scam submissions, assessments, and reports",
	audit: "Audit log",
}

/** Export Bundle states (DOMAIN-MODEL `export_bundles`). `expired` keeps the request row after the file is removed. */
export const EXPORT_BUNDLE_STATUSES = ["queued", "building", "ready", "failed", "expired"] as const

export type ExportBundleStatus = (typeof EXPORT_BUNDLE_STATUSES)[number]

/** Most recent bundles returned by the list route. */
export const EXPORT_BUNDLE_LIST_LIMIT = 50

export const CreateExportBundleRequestSchema = z.object({
	datasets: z
		.array(z.enum(EXPORT_DATASETS))
		.min(1, "Select at least one data set")
		.max(EXPORT_DATASETS.length)
		.refine(
			datasets => new Set(datasets).size === datasets.length,
			"Each data set can be selected once"
		),
})

export type CreateExportBundleRequest = z.infer<typeof CreateExportBundleRequestSchema>

export const ExportBundleSchema = z.object({
	id: z.string().uuid(),
	status: z.enum(EXPORT_BUNDLE_STATUSES),
	datasets: z.array(z.enum(EXPORT_DATASETS)),
	/** SHA-256 of the archive, hex. Set once the bundle is ready; kept after expiry. */
	checksum: z.string().nullable(),
	byteSize: z.number().int().nullable(),
	/** Failure code only (for example BUILD_FAILED). */
	error: z.string().nullable(),
	requestedBy: z.string().nullable(),
	createdAt: z.coerce.date(),
	completedAt: z.coerce.date().nullable(),
	expiresAt: z.coerce.date().nullable(),
})

export type ExportBundle = z.infer<typeof ExportBundleSchema>

export const ExportBundleListSchema = z.object({
	bundles: z.array(ExportBundleSchema),
})

export type ExportBundleList = z.infer<typeof ExportBundleListSchema>

export const ExportBundleIdSchema = z.object({ id: z.string().uuid() })
