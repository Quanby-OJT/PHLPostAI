import { z } from "zod"

/**
 * Privacy requests (ADM-7, TS §4.4 and §4.21; DOMAIN-MODEL `privacy_requests`).
 *
 * Customers are anonymous, so the Session Reference is the only link between a
 * customer and their data. The reference is random, shown once to the customer,
 * and only its hash is stored. It is never the session token.
 */

export const PRIVACY_REQUEST_KINDS = ["access", "delete"] as const
export type PrivacyRequestKind = (typeof PRIVACY_REQUEST_KINDS)[number]

export const PRIVACY_REQUEST_STATUSES = ["received", "fulfilled", "rejected"] as const
export type PrivacyRequestStatus = (typeof PRIVACY_REQUEST_STATUSES)[number]

/** Counts only. A privacy deletion reports what it changed and what it had to leave. */
export const PrivacyRequestResultSchema = z.object({
	conversations: z.number().int().nonnegative(),
	scamSubmissions: z.number().int().nonnegative(),
	escalationContacts: z.number().int().nonnegative(),
	openConversations: z.number().int().nonnegative(),
	heldConversations: z.number().int().nonnegative(),
})

export type PrivacyRequestResult = z.infer<typeof PrivacyRequestResultSchema>

/**
 * Session Reference format: 12 characters from Crockford base32 (no I, L, O, U),
 * shown as three groups of four. 60 bits of randomness, so it cannot be guessed
 * within the rate limits that guard the public endpoints.
 */
export const SESSION_REFERENCE_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"
export const SESSION_REFERENCE_LENGTH = 12

const REFERENCE_PATTERN = /^[0-9A-HJKMNP-TV-Z]{12}$/

/** Strips the display hyphens and spaces and upper-cases, so typed references match. */
export function normalizeSessionReference(input: string): string {
	return input.replace(/[\s-]/g, "").toUpperCase()
}

/** The display form the customer sees: XXXX-XXXX-XXXX. */
export function formatSessionReference(normalized: string): string {
	return `${normalized.slice(0, 4)}-${normalized.slice(4, 8)}-${normalized.slice(8, 12)}`
}

export const SessionReferenceSchema = z
	.string()
	.transform(normalizeSessionReference)
	.refine(value => REFERENCE_PATTERN.test(value), "Enter the 12-character reference")

export const CustomerReferenceResponseSchema = z.object({
	reference: z.string(),
})

export type CustomerReferenceResponse = z.infer<typeof CustomerReferenceResponseSchema>

export const LookupSessionReferenceSchema = z.object({
	reference: SessionReferenceSchema,
})

export const LookupSessionReferenceResultSchema = z.object({
	found: z.boolean(),
})

export const CreatePrivacyRequestSchema = z.object({
	kind: z.enum(PRIVACY_REQUEST_KINDS),
	reference: SessionReferenceSchema,
})

export type CreatePrivacyRequest = z.infer<typeof CreatePrivacyRequestSchema>

export const PrivacyRequestSchema = z.object({
	id: z.string().uuid(),
	kind: z.enum(PRIVACY_REQUEST_KINDS),
	status: z.enum(PRIVACY_REQUEST_STATUSES),
	handledBy: z.string().nullable(),
	fulfilledAt: z.coerce.date().nullable(),
	result: PrivacyRequestResultSchema.nullable(),
	createdAt: z.coerce.date(),
	updatedAt: z.coerce.date(),
})

export type PrivacyRequest = z.infer<typeof PrivacyRequestSchema>

export const PrivacyRequestListSchema = z.object({
	requests: z.array(PrivacyRequestSchema),
})

export type PrivacyRequestList = z.infer<typeof PrivacyRequestListSchema>

/** Most recent requests returned by the list route. */
export const PRIVACY_REQUEST_LIST_LIMIT = 50

export const PrivacyRequestIdSchema = z.object({ id: z.string().uuid() })

/** Error text when a reference matches nothing. It discloses nothing else. */
export const NO_DATA_FOUND_MESSAGE = "No data was found for this reference."
