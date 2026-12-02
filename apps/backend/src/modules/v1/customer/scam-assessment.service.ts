import { BadGatewayException, Injectable, InternalServerErrorException } from "@nestjs/common"
import { eq } from "drizzle-orm"
import { z } from "zod"

import {
	SCAM_SCREENSHOT_MAX_BYTES,
	ScamTrendIndicatorCodeSchema,
	type CustomerAnswer,
} from "@repo/contracts"
import {
	officialContacts,
	riskIndicators,
	scamAssessments,
	scamSubmissionImages,
	scamSubmissions,
} from "@repo/db/schema"

import { db, type DbTransaction } from "@/common/database/database.client"
import { env } from "@/config/env.config"
import { reportingDomains } from "@/modules/v1/analytics/scam-event-metadata"
import { RagGatewayService } from "@/modules/v1/corpus/rag-gateway.service"
import { scamPatternEvidence } from "@/modules/v1/scam-patterns/scam-pattern-signature"
import { ScamPatternsService } from "@/modules/v1/scam-patterns/scam-patterns.service"
import { maskTrackingNumber, scanForTrackingNumber } from "@/modules/v1/tracking/tracking-number"

import { ConversationService } from "./conversation.service"
import { type InquiryClassification } from "./customer-chat.service"
import { replyLanguageFor, withLanguageNotice } from "./customer-language"
import {
	hasPaymentRequest,
	inspectScamLinks,
	maskScamInput,
	resolveScamAssessment,
} from "./scam-checks"
import { inspectScamContactFields } from "./scam-contacts"
import { formatScamAssessment, SCAM_INDICATORS, type ScamIndicator } from "./scam-copy"

const RagScamResultSchema = z.object({
	maskedQuery: z.string().max(12000),
	injection: z.boolean(),
	language: z.enum(["en", "fil", "ceb", "ilo", "unsupported"]).nullable(),
	assessment: z.unknown(),
})

const UNAVAILABLE_MASKED_QUERY = "[SUBMISSION REDACTED]"
const ScreenshotExtractionSchema = z.union([
	z.object({ unreadable: z.literal(true) }),
	z.object({
		text: z.string().trim().min(1).max(4000),
		image: z.base64().max(Math.ceil(SCAM_SCREENSHOT_MAX_BYTES / 3) * 4),
	}),
])

@Injectable()
export class ScamAssessmentService {
	private readonly trackingPattern = new RegExp(env.TRACKING_NUMBER_PATTERN)

	constructor(
		private readonly conversationService: ConversationService,
		private readonly ragGateway: RagGatewayService,
		private readonly patterns: ScamPatternsService
	) {}

	async extractScreenshot(input: Parameters<RagGatewayService["extractScamScreenshot"]>[0]) {
		const parsed = ScreenshotExtractionSchema.safeParse(
			await this.ragGateway.extractScamScreenshot(input)
		)
		const unavailable = "Screenshot reading is unavailable. Please paste the message."
		if (!parsed.success) throw new BadGatewayException(unavailable)
		if ("unreadable" in parsed.data) return null
		const image = Buffer.from(parsed.data.image, "base64")
		if (
			image.length > SCAM_SCREENSHOT_MAX_BYTES ||
			!image.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))
		) {
			throw new BadGatewayException(unavailable)
		}
		return { text: parsed.data.text, image }
	}

	/** Remove identifying submission evidence while keeping the assessment for counts. */
	async anonymizeSubmission(submissionId: string, transaction?: DbTransaction) {
		await (transaction ?? db)
			.update(scamSubmissions)
			.set({
				contentMasked: "[SUBMISSION ANONYMIZED]",
				extractedUrls: [],
				patternEvidence: null,
				imageRef: null,
				updatedAt: new Date(),
			})
			.where(eq(scamSubmissions.id, submissionId))
	}

	async evaluate(input: {
		query: string
		principal: string
		permissions: readonly string[]
		correlationId: string
		actorType: "user" | "customer"
	}) {
		const [contacts, indicators] = await Promise.all([
			db
				.select({ kind: officialContacts.kind, value: officialContacts.value })
				.from(officialContacts)
				.where(eq(officialContacts.isActive, true)),
			db
				.select({
					code: riskIndicators.code,
					name: riskIndicators.name,
					weight: riskIndicators.weight,
				})
				.from(riskIndicators)
				.where(eq(riskIndicators.isActive, true)),
		])
		const active = new Map(indicators.map(row => [row.code, row]))
		const links = inspectScamLinks(
			input.query,
			contacts.filter(row => row.kind === "domain").map(row => row.value)
		)
		const contactFields = inspectScamContactFields(input.query, contacts, links.textWithoutLinks)
		const deterministic: ScamIndicator[] = []
		if (hasPaymentRequest(links.textWithoutLinks)) deterministic.push("payment_request")
		if (links.unofficialDomain) deterministic.push("unofficial_domain")
		if (links.lookalikeDomain) deterministic.push("lookalike_domain")
		if (links.suspiciousLink) deterministic.push("suspicious_link")
		if (contactFields.unofficialSender) deterministic.push("unofficial_sender")
		if (contactFields.unofficialPaymentChannel) deterministic.push("unofficial_payment_channel")

		let query = contactFields.textWithoutContactValues
		for (
			let scan = scanForTrackingNumber(query, this.trackingPattern);
			scan.kind === "number";
			scan = scanForTrackingNumber(query, this.trackingPattern)
		) {
			query = maskTrackingNumber(query, scan)
		}
		const maskedInput = maskScamInput(query)
		const evidence = scamPatternEvidence(links.domains, contactFields.senderValue)
		const match = await this.patterns.match(evidence, maskedInput, input)
		const upstream = await this.ragGateway
			.assessScam({
				query: maskedInput,
				approvedIndicators: indicators.map(row => row.code),
				customIndicators: indicators
					.filter(row => !(SCAM_INDICATORS as readonly string[]).includes(row.code))
					.map(({ code, name }) => ({ code, name })),
				deterministicIndicators: deterministic,
				userId: input.principal,
				permissions: input.permissions,
				requestId: input.correlationId,
				actorType: input.actorType,
			})
			.catch(() => null)
		const parsed = RagScamResultSchema.safeParse(upstream)
		const screened = parsed.success ? parsed.data : null
		if (screened?.injection) deterministic.push("prompt_injection")
		const base = resolveScamAssessment(
			deterministic,
			new Map(indicators.map(row => [row.code, row.weight])),
			screened?.assessment
		)
		const assessment = match
			? {
					...base,
					riskLevel: "high" as const,
					confidence: Math.max(base.confidence, match.confidence),
				}
			: base
		return {
			assessment,
			matchedPatternId: match?.id,
			patternEvidence: evidence,
			findings: assessment.indicators.flatMap(code => {
				const indicator = active.get(code)
				return indicator ? [indicator] : []
			}),
			links,
			maskedQuery: screened?.maskedQuery || UNAVAILABLE_MASKED_QUERY,
			language: screened?.language ?? null,
		}
	}

	async answer(input: {
		conversationId: string
		query: string
		classification: InquiryClassification
		sessionLanguage: string
		principal: string
		permissions: readonly string[]
		correlationId: string
		requestStartedAt?: number
		image?: Buffer
	}): Promise<CustomerAnswer> {
		const result = await this.evaluate({ ...input, actorType: "customer" })
		const { assessment, links, matchedPatternId, maskedQuery, patternEvidence } = result
		const isUncertain = assessment.riskLevel === "uncertain"
		const detected = input.classification.language ?? result.language
		const language = replyLanguageFor(detected, input.sessionLanguage)
		const reply = withLanguageNotice(
			formatScamAssessment(
				assessment.riskLevel,
				assessment.indicators,
				language,
				new Map(result.findings.map(row => [row.code, row.name])),
				Boolean(matchedPatternId)
			),
			detected
		)
		const scamSubmissionId = crypto.randomUUID()
		const { assistantMessageId } = await this.conversationService.recordTurn({
			conversationId: input.conversationId,
			maskedQuery,
			inquiryCategory: "scam",
			language: detected ?? undefined,
			answer: reply,
			answerKind: isUncertain ? "uncertain" : "tool",
			confidence: assessment.confidence,
			traceId: input.correlationId,
			requestStartedAt: input.requestStartedAt,
			additionalEvents: [
				{
					kind: "scam_assessed",
					payload: {
						submissionId: scamSubmissionId,
						riskLevel: assessment.riskLevel,
						indicators: assessment.indicators.filter(
							code => ScamTrendIndicatorCodeSchema.safeParse(code).success
						),
						matchedPatternId,
						lookalikeDomains: reportingDomains(links.lookalikeDomains),
					},
				},
			],
			onRecorded: async tx => {
				let imageRef: string | null = null
				if (input.image) {
					imageRef = crypto.randomUUID()
					try {
						await tx.insert(scamSubmissionImages).values({ id: imageRef, image: input.image })
					} catch {
						// Avoid propagating Drizzle errors that include the image as a SQL parameter.
						throw new InternalServerErrorException("Could not store the screenshot assessment.")
					}
				}
				await tx.insert(scamSubmissions).values({
					id: scamSubmissionId,
					conversationId: input.conversationId,
					kind: imageRef ? "image" : links.kind,
					imageRef,
					contentMasked: maskedQuery,
					extractedUrls: links.extractedUrls,
					patternEvidence,
				})
				await tx.insert(scamAssessments).values({
					...assessment,
					submissionId: scamSubmissionId,
					matchedPatternId,
					guidanceKey: assessment.riskLevel,
				})
			},
		})
		return {
			answer: reply,
			conversationId: input.conversationId,
			messageId: assistantMessageId,
			sources: [],
			citations: [],
			answerKind: "tool",
			isIDontKnow: isUncertain,
			scamAssessment: assessment,
			scamSubmissionId,
			...(matchedPatternId && { matchedScamPatternId: matchedPatternId }),
		}
	}
}
