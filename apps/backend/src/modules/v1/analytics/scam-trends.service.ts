import { Injectable } from "@nestjs/common"
import { sql } from "drizzle-orm"

import {
	SCAM_INDICATOR_CODE_PATTERN,
	SCAM_REPORTING_DOMAIN_PATTERN,
	ScamFindingSchema,
	ScamRiskLevelSchema,
	ScamTrendsSchema,
	type ScamTrendsFilters,
} from "@repo/contracts"

import { db } from "@/common/database/database.client"

export function scamTrendsQuery({ startDate, endDate }: ScamTrendsFilters) {
	return sql`
		WITH period_events AS (
			SELECT DISTINCT ON (kind, subject_id) kind, subject_id, payload, occurred_at
			FROM (
				SELECT id, kind, payload, occurred_at,
					coalesce(
						CASE WHEN kind = 'scam_assessed' THEN payload->>'submissionId'
							ELSE payload->>'reportId' END,
						id::text
					) AS subject_id
				FROM interaction_events
				WHERE kind IN ('scam_assessed', 'scam_reported', 'scam_report_reviewed')
					AND occurred_at >= (${startDate}::date::timestamp AT TIME ZONE 'Asia/Manila')
					AND occurred_at < ((${endDate}::date + 1)::timestamp AT TIME ZONE 'Asia/Manila')
			) e
			ORDER BY kind, subject_id, occurred_at, id
		), assessments AS (
			SELECT subject_id, payload, occurred_at FROM period_events WHERE kind = 'scam_assessed'
		), daily AS (
			SELECT to_char(occurred_at AT TIME ZONE 'Asia/Manila', 'YYYY-MM-DD') AS date,
				count(*)::int AS count
			FROM assessments GROUP BY date
		), risks AS (
			SELECT payload->>'riskLevel' AS code, count(*)::int AS count
			FROM assessments
			WHERE payload->>'riskLevel' IN (${sql.join(
				ScamRiskLevelSchema.options.map(value => sql`${value}`),
				sql`, `
			)})
			GROUP BY code
		), indicators AS (
			SELECT indicator.code, count(DISTINCT a.subject_id)::int AS count
			FROM assessments a
			CROSS JOIN LATERAL jsonb_array_elements_text(
				CASE WHEN jsonb_typeof(a.payload->'indicators') = 'array' THEN a.payload->'indicators' END
			) AS indicator(code)
			WHERE length(indicator.code) <= 60 AND indicator.code ~ ${SCAM_INDICATOR_CODE_PATTERN.source}
			GROUP BY indicator.code
		), findings AS (
			SELECT payload->>'finding' AS code, count(*)::int AS count
			FROM period_events WHERE kind = 'scam_report_reviewed'
				AND payload->>'finding' IN (${sql.join(
					ScamFindingSchema.options.map(value => sql`${value}`),
					sql`, `
				)})
			GROUP BY code
		), patterns AS (
			SELECT p.id, p.title,
				to_char(p.first_seen AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "firstSeen",
				to_char(max(a.occurred_at) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "lastSeen",
				count(*)::int AS "matchCount"
			FROM scam_patterns p
			JOIN assessments a ON a.payload->>'matchedPatternId' = p.id::text
			WHERE p.is_active
			GROUP BY p.id
			ORDER BY "matchCount" DESC, "lastSeen" DESC, p.id
			LIMIT 10
		), domains AS (
			SELECT d.domain, count(DISTINCT r.subject_id)::int AS count
			FROM period_events r
			JOIN LATERAL (
				SELECT a.payload->'lookalikeDomains' AS domains
				FROM interaction_events a
				WHERE a.kind = 'scam_assessed' AND a.payload->>'submissionId' = r.payload->>'submissionId'
				ORDER BY a.occurred_at, a.id LIMIT 1
			) a ON r.kind = 'scam_reported'
			CROSS JOIN LATERAL jsonb_array_elements_text(
				CASE WHEN jsonb_typeof(a.domains) = 'array' THEN a.domains END
			) AS d(domain)
			WHERE length(d.domain) <= 253 AND d.domain ~ ${SCAM_REPORTING_DOMAIN_PATTERN.source}
				AND d.domain !~ '[0-9]{7}'
			GROUP BY d.domain ORDER BY count DESC, d.domain
			LIMIT 10
		)
		SELECT
			coalesce((SELECT jsonb_agg(d ORDER BY date) FROM daily d), '[]') AS daily,
			coalesce((SELECT jsonb_agg(r ORDER BY count DESC, code) FROM risks r), '[]') AS "byRisk",
			coalesce((SELECT jsonb_agg(i ORDER BY count DESC, code) FROM indicators i), '[]') AS "byIndicator",
			coalesce((SELECT jsonb_agg(f ORDER BY count DESC, code) FROM findings f), '[]') AS "byFinding",
			coalesce((SELECT jsonb_agg(p ORDER BY "matchCount" DESC, "lastSeen" DESC, id) FROM patterns p), '[]') AS patterns,
			coalesce((SELECT jsonb_agg(d ORDER BY count DESC, domain) FROM domains d), '[]') AS domains
	`
}

@Injectable()
export class ScamTrendsService {
	async getTrends(filters: ScamTrendsFilters) {
		const { rows } = await db.execute(scamTrendsQuery(filters))
		return ScamTrendsSchema.parse(rows[0])
	}
}
