import { Inject, Injectable } from "@nestjs/common"
import type { Readable } from "node:stream"
import { ORPCError } from "@orpc/server"
import { and, asc, desc, eq, lte, sql } from "drizzle-orm"

import {
	EXPORT_BUNDLE_LIST_LIMIT,
	type ExportBundle,
	type ExportBundleStatus,
	type ExportDataset,
} from "@repo/contracts"
import { exportBundles } from "@repo/db/schema"

import { AuditService } from "@/common/audit/audit.service"
import { db } from "@/common/database/database.client"
import { env } from "@/config/env.config"

import { ensureTableReadable, ExportReadError, tablesForDatasets } from "./export-datasets"
import { EXPORT_STORAGE, type ExportStorage } from "./export-storage"

export const AUDIT_EXPORT_REQUESTED = "privacy.export.requested"
export const AUDIT_EXPORT_COMPLETED = "privacy.export.completed"
export const AUDIT_EXPORT_FAILED = "privacy.export.failed"
export const AUDIT_EXPORT_DOWNLOADED = "privacy.export.downloaded"
export const AUDIT_EXPORT_EXPIRED = "privacy.export.expired"
export const EXPORT_RESOURCE_TYPE = "export_bundle"

/** A bundle that has been `building` this long is treated as abandoned and requeued. */
export const STALE_BUILD_HOURS = 6

export type BundleRow = typeof exportBundles.$inferSelect

export function toExportBundle(row: BundleRow): ExportBundle {
	return {
		id: row.id,
		status: row.status,
		datasets: (row.scope?.datasets ?? []) as ExportDataset[],
		checksum: row.checksum ?? null,
		byteSize: row.byteSize ?? null,
		error: row.error ?? null,
		requestedBy: row.requestedBy ?? null,
		createdAt: row.createdAt,
		completedAt: row.completedAt ?? null,
		expiresAt: row.expiresAt ?? null,
	}
}

/** Outcome of a download request. The controller maps each to an HTTP status. */
export type DownloadDecision =
	| { kind: "not_found" }
	| { kind: "not_ready"; status: ExportBundleStatus }
	| { kind: "gone" }
	| { kind: "ready" }

/**
 * Decides whether a bundle can be downloaded now (ADM-6 expiry rule). An expired bundle
 * is never served; the caller removes its file and records the expiry, and the request
 * row stays. Pure, so the rule is tested without a database.
 */
export function decideDownload(input: {
	row: Pick<BundleRow, "status" | "expiresAt" | "fileRef"> | null
	now: Date
	fileExists: boolean
}): DownloadDecision {
	const { row, now, fileExists } = input
	if (row === null) return { kind: "not_found" }
	if (row.status === "expired") return { kind: "gone" }
	if (row.status !== "ready") return { kind: "not_ready", status: row.status }
	if (row.expiresAt === null || row.expiresAt.getTime() <= now.getTime()) return { kind: "gone" }
	if (row.fileRef === null || !fileExists) return { kind: "gone" }
	return { kind: "ready" }
}

export interface DownloadHandle {
	stream: Readable
	filename: string
	checksum: string
	byteSize: number
}

export type OpenDownloadResult =
	| { kind: "ok"; handle: DownloadHandle }
	| { kind: "not_found" }
	| { kind: "not_ready"; status: ExportBundleStatus }
	| { kind: "gone" }

export interface ReadyResult {
	fileRef: string
	checksum: string
	byteSize: number
	rowCounts: Record<string, number>
}

@Injectable()
export class ExportsService {
	constructor(
		private readonly auditService: AuditService,
		@Inject(EXPORT_STORAGE) private readonly storage: ExportStorage
	) {}

	/** Queues a bundle and writes the request audit entry, with its scope, in the same transaction. */
	async create(datasets: ExportDataset[], actorId: string): Promise<ExportBundle> {
		// Refuse before queuing: a bundle that cannot read its tables must not be requested at all.
		for (const table of tablesForDatasets(datasets)) {
			try {
				await ensureTableReadable(table)
			} catch (error) {
				if (error instanceof ExportReadError) {
					throw new ORPCError("INTERNAL_SERVER_ERROR", {
						message: `Export not queued: the database role cannot read ${table}.`,
					})
				}
				throw error
			}
		}
		const row = await db.transaction(async tx => {
			const [inserted] = await tx
				.insert(exportBundles)
				.values({ scope: { datasets: [...datasets] }, requestedBy: actorId })
				.returning()
			if (!inserted) throw new Error("Export bundle insert returned no row")
			await this.auditService.writeAudit(
				{
					actorId,
					actorType: "user",
					action: AUDIT_EXPORT_REQUESTED,
					resourceType: EXPORT_RESOURCE_TYPE,
					resourceId: inserted.id,
					after: { scope: { datasets: [...datasets] } },
				},
				tx
			)
			return inserted
		})
		return toExportBundle(row)
	}

	async list(): Promise<ExportBundle[]> {
		const rows = await db
			.select()
			.from(exportBundles)
			.orderBy(desc(exportBundles.createdAt), desc(exportBundles.id))
			.limit(EXPORT_BUNDLE_LIST_LIMIT)
		return rows.map(toExportBundle)
	}

	async get(id: string): Promise<ExportBundle | null> {
		const row = await this.findRow(id)
		return row ? toExportBundle(row) : null
	}

	/**
	 * Takes the oldest queued bundle and marks it `building`. The row is locked while it is
	 * claimed, so two app instances never build the same bundle.
	 */
	async claimNext(): Promise<BundleRow | null> {
		return db.transaction(async tx => {
			const [next] = await tx
				.select({ id: exportBundles.id })
				.from(exportBundles)
				.where(eq(exportBundles.status, "queued"))
				.orderBy(asc(exportBundles.createdAt))
				.limit(1)
				.for("update", { skipLocked: true })
			if (!next) return null
			const [claimed] = await tx
				.update(exportBundles)
				.set({ status: "building", updatedAt: new Date() })
				.where(eq(exportBundles.id, next.id))
				.returning()
			return claimed ?? null
		})
	}

	/** Returns bundles stuck in `building` (an interrupted build) to the queue. */
	async requeueStale(now: Date): Promise<number> {
		const cutoff = new Date(now.getTime() - STALE_BUILD_HOURS * 60 * 60 * 1000)
		const result = await db
			.update(exportBundles)
			.set({ status: "queued", updatedAt: now })
			.where(and(eq(exportBundles.status, "building"), lte(exportBundles.updatedAt, cutoff)))
			.returning({ id: exportBundles.id })
		return result.length
	}

	async markReady(id: string, result: ReadyResult, now: Date): Promise<void> {
		const expiresAt = new Date(now.getTime() + env.EXPORT_RETENTION_DAYS * 24 * 60 * 60 * 1000)
		await db.transaction(async tx => {
			const [row] = await tx
				.update(exportBundles)
				.set({
					status: "ready",
					fileRef: result.fileRef,
					checksum: result.checksum,
					byteSize: result.byteSize,
					completedAt: now,
					expiresAt,
					error: null,
					updatedAt: now,
				})
				.where(and(eq(exportBundles.id, id), eq(exportBundles.status, "building")))
				.returning()
			if (!row) return
			await this.auditService.writeAudit(
				{
					actorId: null,
					actorType: "system",
					action: AUDIT_EXPORT_COMPLETED,
					resourceType: EXPORT_RESOURCE_TYPE,
					resourceId: id,
					after: {
						checksum: result.checksum,
						byteSize: result.byteSize,
						rowCounts: result.rowCounts,
						expiresAt: expiresAt.toISOString(),
					},
				},
				tx
			)
		})
	}

	/** Records a failed build with a code only. The message and any data stay out of the row and the audit entry. */
	async markFailed(id: string, code: string, now: Date): Promise<void> {
		await db.transaction(async tx => {
			const [row] = await tx
				.update(exportBundles)
				.set({ status: "failed", error: code, updatedAt: now })
				.where(and(eq(exportBundles.id, id), eq(exportBundles.status, "building")))
				.returning()
			if (!row) return
			await this.auditService.writeAudit(
				{
					actorId: null,
					actorType: "system",
					action: AUDIT_EXPORT_FAILED,
					resourceType: EXPORT_RESOURCE_TYPE,
					resourceId: id,
					after: { error: code },
				},
				tx
			)
		})
	}

	/**
	 * Opens a bundle for download. The download is audited before any byte is sent. An
	 * expired or missing file is removed and the row marked `expired`, and the caller gets `gone`.
	 */
	async openDownload(id: string, actorId: string, now: Date): Promise<OpenDownloadResult> {
		const row = await this.findRow(id)
		const fileExists = row?.fileRef ? await this.storage.exists(row.fileRef) : false
		const decision = decideDownload({ row, now, fileExists })

		if (decision.kind === "not_found") return { kind: "not_found" }
		if (decision.kind === "not_ready") return { kind: "not_ready", status: decision.status }
		if (decision.kind === "gone") {
			// A bundle that is past its period, or whose file has gone missing, is expired now.
			if (row !== null && row.status === "ready") await this.expire(row, now)
			return { kind: "gone" }
		}
		if (row === null || row.fileRef === null) return { kind: "gone" }

		await this.auditService.writeAudit({
			actorId,
			actorType: "user",
			action: AUDIT_EXPORT_DOWNLOADED,
			resourceType: EXPORT_RESOURCE_TYPE,
			resourceId: row.id,
			after: { checksum: row.checksum, byteSize: row.byteSize },
		})
		return {
			kind: "ok",
			handle: {
				stream: await this.storage.read(row.fileRef),
				filename: `phlpost-export-${row.id}.tar.gz`,
				checksum: row.checksum ?? "",
				byteSize: row.byteSize ?? 0,
			},
		}
	}

	/**
	 * Aborts incomplete S3 uploads of archives that are older than the stale-build window. A
	 * build that has not finished in that time has been requeued, so its upload is dead.
	 */
	async abortStaleUploads(now: Date): Promise<number> {
		return this.storage.abortStaleUploads(
			new Date(now.getTime() - STALE_BUILD_HOURS * 60 * 60 * 1000)
		)
	}

	/** Expires every ready bundle past its period. Safe to repeat. */
	async expireDue(now: Date): Promise<number> {
		const due = await db
			.select()
			.from(exportBundles)
			.where(and(eq(exportBundles.status, "ready"), lte(exportBundles.expiresAt, now)))
			.limit(100)
		for (const row of due) {
			await this.expire(row, now)
		}
		return due.length
	}

	/**
	 * Removes the archive and marks the row `expired`. The row keeps its checksum and
	 * request history. The status test in the update makes a concurrent expiry a no-op.
	 */
	private async expire(row: BundleRow, now: Date): Promise<void> {
		if (row.fileRef) {
			await this.storage.remove(row.fileRef)
		}
		await db.transaction(async tx => {
			const [updated] = await tx
				.update(exportBundles)
				.set({ status: "expired", fileRef: null, updatedAt: now })
				.where(and(eq(exportBundles.id, row.id), sql`${exportBundles.status} <> 'expired'`))
				.returning({ id: exportBundles.id })
			if (!updated) return
			await this.auditService.writeAudit(
				{
					actorId: null,
					actorType: "system",
					action: AUDIT_EXPORT_EXPIRED,
					resourceType: EXPORT_RESOURCE_TYPE,
					resourceId: row.id,
					after: { checksum: row.checksum },
				},
				tx
			)
		})
	}

	private async findRow(id: string): Promise<BundleRow | null> {
		const [row] = await db.select().from(exportBundles).where(eq(exportBundles.id, id)).limit(1)
		return row ?? null
	}
}
