import { createHmac } from "node:crypto"
import { z } from "zod"

import type { ScamPatternEvidence } from "@repo/db/schema"

import { env } from "@/config/env.config"

import { inspectScamLinks, maskScamInput } from "../customer/scam-checks"
import { normalizeOfficialContact } from "../customer/scam-contacts"

export const ScamEmbeddingSchema = z.object({
	embeddingModel: z.string().min(1),
	embedding: z
		.array(z.number())
		.min(1)
		.max(3072)
		.refine(vector => vector.some(value => value !== 0)),
	semantic: z.boolean(),
})

type ScamEmbedding = z.infer<typeof ScamEmbeddingSchema>

const KEY_PHRASES = [
	"redelivery fee",
	"delivery fee",
	"release fee",
	"customs clearance",
	"tracking number",
	"confirm your address",
	"verify your address",
	"update your address",
	"confirm your details",
	"delivery attempt failed",
	"parcel is on hold",
	"parcel will be returned",
	"pay now",
	"final notice",
	"bayad sa paghahatid",
	"kumpirmahin ang address",
]

function fingerprint(kind: "domain" | "sender", value: string): string {
	return createHmac("sha256", env.BETTER_AUTH_SECRET)
		.update(`scam-pattern:${kind}:v1\0${value}`)
		.digest("hex")
}

export function scamPatternEvidence(
	domains: string[],
	senderValue: string | null
): ScamPatternEvidence {
	const normalizedSender = senderValue?.normalize("NFKC").trim().replace(/\s+/gu, " ").toLowerCase()
	return {
		domains: domains.map(domain => fingerprint("domain", domain)),
		sender: normalizedSender ? fingerprint("sender", normalizedSender) : null,
	}
}

export function prepareScamTemplate(text: string): string {
	return (
		maskScamInput(
			inspectScamLinks(text, [])
				.textWithoutLinks.replace(
					/^(?:from|sender|to|cc|bcc|reply-to|return-path|payment channel|payment method):[^\r\n]*(?:\r?\n[ \t]+[^\r\n]*)*/gimu,
					""
				)
				.replace(
					/\b(?:contact|customer|recipient|addressee|name|shipping address|delivery address|reference|order|tracking)(?:\s+(?:number|no\.?|id))?\s*[:=][^\r\n,;]+/giu,
					"[PRIVATE_DETAIL]"
				)
		)
			.replace(/\b\d[\p{L}\p{N}-]*\b/gu, "[NUMBER]")
			.trim() || "[SUBMISSION REDACTED]"
	)
}

export function extractKeyPhrases(text: string) {
	const normalized = text.toLowerCase().replace(/\s+/gu, " ")
	return KEY_PHRASES.filter(phrase => new RegExp(`\\b${phrase}\\b`, "u").test(normalized))
}

export function allowedPatternEvidence(
	evidence: ScamPatternEvidence,
	contacts: readonly { kind: "domain" | "sender" | "payment-channel"; value: string }[]
): ScamPatternEvidence {
	const official = new Set(
		contacts.flatMap(({ kind, value }) => {
			const normalized = normalizeOfficialContact(kind, value)
			return normalized && kind !== "payment-channel" ? [fingerprint(kind, normalized)] : []
		})
	)
	return {
		domains: evidence.domains.filter(domain => !official.has(domain)),
		sender: evidence.sender && !official.has(evidence.sender) ? evidence.sender : null,
	}
}

export function exactMatchScore(stored: ScamPatternEvidence, query: ScamPatternEvidence) {
	const domainMatch = stored.domains.some(domain => query.domains.includes(domain))
	const senderMatch = query.sender !== null && stored.sender === query.sender
	return Number(domainMatch) + Number(senderMatch)
}

export function semanticSimilarity(stored: ScamEmbedding, query: ScamEmbedding): number | null {
	if (
		!stored.semantic ||
		!query.semantic ||
		stored.embeddingModel !== query.embeddingModel ||
		stored.embedding.length !== query.embedding.length
	)
		return null

	let dot = 0
	let storedNorm = 0
	let queryNorm = 0
	for (const [index, value] of stored.embedding.entries()) {
		const other = query.embedding[index]!
		dot += value * other
		storedNorm += value * value
		queryNorm += other * other
	}
	const similarity = dot / Math.sqrt(storedNorm * queryNorm)
	return Number.isFinite(similarity) ? Math.max(-1, Math.min(1, similarity)) : null
}
