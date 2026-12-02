import { Injectable } from "@nestjs/common"
import { and, desc, eq, gte, inArray, sql } from "drizzle-orm"

import { integrationLog } from "@repo/db/schema"

import { db } from "@/common/database/database.client"

export interface ConnectorCallStats {
	connectorCode: string
	calls: number
	successes: number
	medianLatencyMs: number | null
	p95LatencyMs: number | null
}

export interface ConnectorLastError {
	connectorCode: string
	message: string
	at: Date
}

/** Reads `integration_log` for the connectors screen; only codes, outcomes and timings. */
@Injectable()
export class TrackingConnectorsRepository {
	async callStats(codes: readonly string[], since: Date): Promise<ConnectorCallStats[]> {
		if (codes.length === 0) return []
		const rows = await db
			.select({
				connectorCode: integrationLog.connectorCode,
				calls: sql<number>`count(*)::int`,
				successes: sql<number>`count(*) filter (where ${integrationLog.outcome} in ('success', 'not_found'))::int`,
				medianLatencyMs: sql<
					number | null
				>`percentile_cont(0.5) within group (order by ${integrationLog.latencyMs})`,
				p95LatencyMs: sql<
					number | null
				>`percentile_cont(0.95) within group (order by ${integrationLog.latencyMs})`,
			})
			.from(integrationLog)
			.where(
				and(
					inArray(integrationLog.connectorCode, [...codes]),
					eq(integrationLog.direction, "outbound"),
					gte(integrationLog.createdAt, since)
				)
			)
			.groupBy(integrationLog.connectorCode)
		return rows.map(row => ({
			...row,
			medianLatencyMs: row.medianLatencyMs === null ? null : Number(row.medianLatencyMs),
			p95LatencyMs: row.p95LatencyMs === null ? null : Number(row.p95LatencyMs),
		}))
	}

	async lastErrors(codes: readonly string[]): Promise<ConnectorLastError[]> {
		if (codes.length === 0) return []
		const rows = await db
			.selectDistinctOn([integrationLog.connectorCode], {
				connectorCode: integrationLog.connectorCode,
				message: integrationLog.error,
				at: integrationLog.createdAt,
			})
			.from(integrationLog)
			.where(
				and(
					inArray(integrationLog.connectorCode, [...codes]),
					inArray(integrationLog.outcome, ["error", "timeout"])
				)
			)
			.orderBy(integrationLog.connectorCode, desc(integrationLog.createdAt))
		return rows.map(row => ({
			connectorCode: row.connectorCode,
			message: row.message ?? "Unknown error",
			at: row.at,
		}))
	}
}
