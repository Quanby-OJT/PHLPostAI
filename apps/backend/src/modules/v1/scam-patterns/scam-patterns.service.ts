import {
	ConflictException,
	Injectable,
	NotFoundException,
	ServiceUnavailableException,
} from "@nestjs/common"
import { asc, count, desc, eq, sql } from "drizzle-orm"

import type { SetScamPatternActivation } from "@repo/contracts"
import {
	officialContacts,
	scamAssessments,
	scamPatterns,
	scamReports,
	scamSubmissions,
	type ScamPatternEvidence,
} from "@repo/db/schema"

import { AuditService } from "@/common/audit/audit.service"
import { db } from "@/common/database/database.client"

import { AssistantSettingsService } from "../assistant/assistant-settings.service"
import { RagGatewayService } from "../corpus/rag-gateway.service"
import {
	allowedPatternEvidence,
	exactMatchScore,
	extractKeyPhrases,
	prepareScamTemplate,
	ScamEmbeddingSchema,
	semanticSimilarity,
} from "./scam-pattern-signature"

const PAGE_SIZE = 25
type EmbedActor = Omit<Parameters<RagGatewayService["embedScam"]>[0], "query">

@Injectable()
export class ScamPatternsService {
	constructor(
		private readonly ragGateway: RagGatewayService,
		private readonly settings: AssistantSettingsService,
		private readonly audit: AuditService
	) {}

	private async embed(query: string, actor: EmbedActor) {
		const response = await this.ragGateway.embedScam({ ...actor, query }).catch(() => null)
		return ScamEmbeddingSchema.safeParse(response).data ?? null
	}

	async match(evidence: ScamPatternEvidence, maskedQuery: string, actor: EmbedActor) {
		const active = await db
			.select({ id: scamPatterns.id, signature: scamPatterns.signature })
			.from(scamPatterns)
			.where(eq(scamPatterns.isActive, true))
			.orderBy(asc(scamPatterns.id))
		let exact: { id: string; score: number } | null = null
		for (const pattern of active) {
			const score = exactMatchScore(pattern.signature, evidence)
			if (score > (exact?.score ?? 0)) exact = { id: pattern.id, score }
		}
		if (exact) return { id: exact.id, confidence: 1 }
		if (!active.some(pattern => pattern.signature.semantic)) return null
		const [query, { scamPatternSimilarityThreshold }] = await Promise.all([
			this.embed(prepareScamTemplate(maskedQuery), actor),
			this.settings.get(),
		])
		if (!query?.semantic) return null
		let best: { id: string; confidence: number } | null = null
		for (const pattern of active) {
			const score = semanticSimilarity(pattern.signature, query)
			if (
				score !== null &&
				score >= scamPatternSimilarityThreshold &&
				(!best || score > best.confidence)
			) {
				best = { id: pattern.id, confidence: score }
			}
		}
		return best
	}

	async create(reportId: string, actor: EmbedActor) {
		const [source] = await db
			.select({
				finding: scamReports.finding,
				content: scamSubmissions.contentMasked,
				evidence: scamSubmissions.patternEvidence,
				firstSeen: scamSubmissions.createdAt,
				patternId: scamPatterns.id,
			})
			.from(scamReports)
			.innerJoin(scamSubmissions, eq(scamSubmissions.id, scamReports.submissionId))
			.leftJoin(scamPatterns, eq(scamPatterns.sourceReportId, scamReports.id))
			.where(eq(scamReports.id, reportId))
		if (!source) throw new NotFoundException("Scam report not found")
		if (source.finding !== "confirmed_scam") {
			throw new ConflictException("Only confirmed scam reports can be saved as patterns")
		}
		if (source.patternId) return { id: source.patternId }

		const template = prepareScamTemplate(source.content)
		const [embedding, contacts] = await Promise.all([
			this.embed(template, actor),
			db
				.select({ kind: officialContacts.kind, value: officialContacts.value })
				.from(officialContacts)
				.where(eq(officialContacts.isActive, true)),
		])
		if (!embedding) {
			throw new ServiceUnavailableException(
				"Scam pattern embedding unavailable. Try again shortly."
			)
		}
		const evidence = allowedPatternEvidence(
			source.evidence ?? { domains: [], sender: null },
			contacts
		)
		if (!embedding.semantic && evidence.domains.length === 0 && !evidence.sender) {
			throw new ConflictException(
				"The report has no retained wording, domains, or sender usable for matching"
			)
		}
		const keyPhrases = extractKeyPhrases(template)

		return db.transaction(async tx => {
			const [current] = await tx
				.select({ id: scamReports.id })
				.from(scamReports)
				.where(eq(scamReports.id, reportId))
				.for("key share")
			if (!current) throw new NotFoundException("Scam report not found")
			const id = crypto.randomUUID()
			const [inserted] = await tx
				.insert(scamPatterns)
				.values({
					id,
					title: `Confirmed scam · ${keyPhrases[0] ?? id.slice(0, 8)}`,
					sourceReportId: reportId,
					firstSeen: source.firstSeen,
					signature: { ...embedding, ...evidence, keyPhrases },
				})
				.onConflictDoNothing({ target: scamPatterns.sourceReportId })
				.returning({ id: scamPatterns.id })
			if (!inserted) {
				const [existing] = await tx
					.select({ id: scamPatterns.id })
					.from(scamPatterns)
					.where(eq(scamPatterns.sourceReportId, reportId))
				if (!existing) throw new Error("Could not find the saved scam pattern")
				return existing
			}
			await this.audit.writeAudit(
				{
					actorId: actor.principal,
					actorType: "user",
					action: "scam.pattern.created",
					resourceType: "scam_pattern",
					resourceId: id,
					after: { sourceReportId: reportId, isActive: true },
				},
				tx
			)
			return inserted
		})
	}

	async list({ page, id }: { page: number; id?: string }) {
		const rows = await db
			.select({
				id: scamPatterns.id,
				title: scamPatterns.title,
				firstSeen: scamPatterns.firstSeen,
				lastSeen:
					sql`greatest(${scamPatterns.firstSeen}, max(${scamSubmissions.createdAt}))`.mapWith(
						scamPatterns.firstSeen
					),
				matchCount: count(scamAssessments.id),
				isActive: scamPatterns.isActive,
			})
			.from(scamPatterns)
			.leftJoin(scamAssessments, eq(scamAssessments.matchedPatternId, scamPatterns.id))
			.leftJoin(scamSubmissions, eq(scamSubmissions.id, scamAssessments.submissionId))
			.where(id ? eq(scamPatterns.id, id) : undefined)
			.groupBy(scamPatterns.id)
			.orderBy(desc(scamPatterns.createdAt), asc(scamPatterns.id))
			.limit(PAGE_SIZE + 1)
			.offset((page - 1) * PAGE_SIZE)
		return {
			patterns: rows.slice(0, PAGE_SIZE).map(row => ({
				...row,
				firstSeen: row.firstSeen.toISOString(),
				lastSeen: row.lastSeen.toISOString(),
			})),
			hasNextPage: rows.length > PAGE_SIZE,
		}
	}

	async setActivation({ id, isActive }: SetScamPatternActivation, actorId: string) {
		return db.transaction(async tx => {
			const [current] = await tx
				.select({ isActive: scamPatterns.isActive })
				.from(scamPatterns)
				.where(eq(scamPatterns.id, id))
				.for("update")
			if (!current) throw new NotFoundException("Scam pattern not found")
			if (current.isActive === isActive) return { id }
			await tx
				.update(scamPatterns)
				.set({ isActive, updatedAt: new Date() })
				.where(eq(scamPatterns.id, id))
			await this.audit.writeAudit(
				{
					actorId,
					actorType: "user",
					action: "scam.pattern.activation_changed",
					resourceType: "scam_pattern",
					resourceId: id,
					before: { isActive: current.isActive },
					after: { isActive },
				},
				tx
			)
			return { id }
		})
	}
}
