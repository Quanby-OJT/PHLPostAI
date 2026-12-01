import { Injectable } from "@nestjs/common"
import { ORPCError } from "@orpc/server"
import { and, desc, gte, ilike, lt, or, sql, type SQL } from "drizzle-orm"

import {
	AUDIT_EXPORT_ROW_LIMIT,
	type AuditExport,
	type AuditExportRequest,
	type AuditPage,
	type AuditSearch,
} from "@repo/contracts"
import { auditLog } from "@repo/db/schema"

import { AuditService } from "@/common/audit/audit.service"
import { db } from "@/common/database/database.client"
import { manilaDayEndExclusive, manilaDayStart } from "@/modules/v1/conversations/transcript-query"

import {
	DENIED_ACTION_PATTERN,
	escapeLike,
	serializableFilters,
	toAuditEntry,
	toCsv,
	toJson,
} from "./audit-log.format"

/**
 * SQL form of deriveOutcome: `after.outcome` when set (`->>` is NULL for a
 * missing or JSON-null field), otherwise the action suffix pattern.
 */
function deniedCondition(): SQL {
	return sql`(case when ${auditLog.after}->>'outcome' is not null then ${auditLog.after}->>'outcome' = 'denied' else ${auditLog.action} ~ ${DENIED_ACTION_PATTERN} end)`
}

/** Audit action written for every successful audit export (ADM-4). */
export const AUDIT_EXPORTED_ACTION = "audit.log.exported"

/**
 * Audit search and export (ADM-4). READ-ONLY over `audit_log`. Insert-only is
 * enforced by the database trigger, so this service has no write path except
 * the export's own audit entry.
 */
@Injectable()
export class AuditLogService {
	constructor(private readonly auditService: AuditService) {}

	async search(filters: AuditSearch): Promise<AuditPage> {
		const where = this.buildWhere(filters)
		const offset = (filters.page - 1) * filters.pageSize

		const [countRow] = await db
			.select({ total: sql<number>`count(*)::int` })
			.from(auditLog)
			.where(where)

		const rows = await db
			.select()
			.from(auditLog)
			.where(where)
			.orderBy(desc(auditLog.createdAt), desc(auditLog.id))
			.limit(filters.pageSize)
			.offset(offset)

		return {
			rows: rows.map(toAuditEntry),
			total: countRow?.total ?? 0,
			page: filters.page,
			pageSize: filters.pageSize,
		}
	}

	/**
	 * Export the filtered entries. The export audit entry is written before the
	 * file is returned: if that write fails, nothing is exported, because a
	 * copy of the audit trail that leaves no trace must not succeed.
	 */
	async export(request: AuditExportRequest, actorId: string): Promise<AuditExport> {
		const where = this.buildWhere(request)
		const rows = await db
			.select()
			.from(auditLog)
			.where(where)
			.orderBy(desc(auditLog.createdAt), desc(auditLog.id))
			.limit(AUDIT_EXPORT_ROW_LIMIT + 1)

		if (rows.length > AUDIT_EXPORT_ROW_LIMIT) {
			throw new ORPCError("BAD_REQUEST", {
				message: `Export is limited to ${AUDIT_EXPORT_ROW_LIMIT} entries. Narrow the filters (for example, a shorter date range).`,
			})
		}

		const entries = rows.map(toAuditEntry)
		const stamp = new Date().toISOString().slice(0, 10)
		const filename = `audit-log-${stamp}.${request.format}`
		const content = request.format === "json" ? toJson(entries) : toCsv(entries)

		try {
			await this.auditService.writeAudit({
				actorId,
				actorType: "user",
				action: AUDIT_EXPORTED_ACTION,
				resourceType: "audit_log",
				resourceId: null,
				after: {
					format: request.format,
					rowCount: entries.length,
					filters: serializableFilters(request),
				},
			})
		} catch {
			throw new ORPCError("INTERNAL_SERVER_ERROR", {
				message: "Export not performed: the audit entry could not be written.",
			})
		}

		return {
			filename,
			contentType: request.format === "json" ? "application/json" : "text/csv",
			content,
			rowCount: entries.length,
		}
	}

	private buildWhere(filters: AuditSearch | AuditExportRequest): SQL | undefined {
		const conditions: SQL[] = []
		if (filters.actor) {
			conditions.push(ilike(auditLog.actorId, `%${escapeLike(filters.actor)}%`))
		}
		if (filters.action) {
			conditions.push(ilike(auditLog.action, `${escapeLike(filters.action)}%`))
		}
		if (filters.target) {
			const pattern = `%${escapeLike(filters.target)}%`
			const targetMatch = or(
				ilike(auditLog.resourceType, pattern),
				ilike(auditLog.resourceId, pattern)
			)
			if (targetMatch) conditions.push(targetMatch)
		}
		if (filters.outcome === "denied") {
			conditions.push(deniedCondition())
		} else if (filters.outcome === "recorded") {
			conditions.push(sql`not ${deniedCondition()}`)
		}
		if (filters.from) conditions.push(gte(auditLog.createdAt, manilaDayStart(filters.from)))
		if (filters.to) conditions.push(lt(auditLog.createdAt, manilaDayEndExclusive(filters.to)))
		return conditions.length > 0 ? and(...conditions) : undefined
	}
}
