import { parse } from "tldts"
import { z } from "zod"

import {
	ScamFindingSchema,
	ScamReportingDomainSchema,
	ScamRiskLevelSchema,
	ScamTrendIndicatorCodeSchema,
} from "@repo/contracts"

function registrableDomain(hostname: string) {
	const parsed = parse(hostname, { extractHostname: false })
	if (!parsed.isIcann || !ScamReportingDomainSchema.safeParse(parsed.domain).success) return null
	return parsed.domain
}

/** Keep only public registrable domains. The PSL is local and requires no network lookup. */
export function reportingDomains(hostnames: readonly string[]): string[] {
	return [...new Set(hostnames.map(registrableDomain).filter(domain => domain !== null))].sort()
}

const assessment = z.strictObject({
	submissionId: z.uuid(),
	riskLevel: ScamRiskLevelSchema,
	indicators: z.array(ScamTrendIndicatorCodeSchema).transform(codes => [...new Set(codes)]),
	matchedPatternId: z.uuid().optional(),
	lookalikeDomains: z
		.array(ScamReportingDomainSchema.refine(domain => registrableDomain(domain) === domain))
		.transform(domains => [...new Set(domains)]),
})

export const scamEventPayloadSchemas = {
	scam_assessed: assessment,
	scam_reported: z.strictObject({ submissionId: z.uuid(), reportId: z.uuid() }),
	scam_report_reviewed: z.strictObject({ reportId: z.uuid(), finding: ScamFindingSchema }),
}

export type ScamEventPayload = z.input<
	(typeof scamEventPayloadSchemas)[keyof typeof scamEventPayloadSchemas]
>
