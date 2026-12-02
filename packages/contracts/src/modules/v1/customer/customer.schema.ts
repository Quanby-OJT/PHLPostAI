import { z } from "zod"

import { ChatCitationSchema } from "../chat/chat.schema.js"

// ============================================================================
// SCHEMAS
// ============================================================================

/** Channels a public session may be opened on. CHN-1/CHN-2 add codes here. */
export const CUSTOMER_CHANNEL_CODES = ["web", "web-widget"] as const
export const CustomerChannelCodeSchema = z.enum(CUSTOMER_CHANNEL_CODES)

/** Languages the assistant serves (PRD non-functional requirements). */
export const CUSTOMER_LANGUAGES = ["en", "fil", "ceb", "ilo"] as const
export const CustomerLanguageSchema = z.enum(CUSTOMER_LANGUAGES)

/**
 * What a customer turn produced (DOMAIN-MODEL `messages.answer_kind`).
 * `answer` is grounded on approved content, `uncertain` is the grounded
 * "I don't have that information", `refusal` is a screened-out question,
 * `tool` is a reply built from a tool result such as a tracking lookup (TRK-1).
 */
export const CustomerAnswerKindSchema = z.enum(["answer", "uncertain", "refusal", "tool"])

export const StartCustomerSessionRequestSchema = z.object({
	channelCode: CustomerChannelCodeSchema.optional().default("web"),
	language: CustomerLanguageSchema.optional().default("en"),
})

/**
 * A new anonymous session. `sessionToken` is returned ONCE and never stored in
 * recoverable form — only its hash is kept — so a lost token cannot be
 * recovered, only replaced. The caller sends it back in `x-customer-session`.
 */
export const CustomerSessionSchema = z.object({
	sessionToken: z.string(),
	channelCode: CustomerChannelCodeSchema,
	language: CustomerLanguageSchema,
	/** When the session lapses if the customer stops sending messages. */
	idleExpiresAt: z.string(),
	welcomeText: z.string().optional(),
})

export const CustomerChannelStatusSchema = z.object({
	enabled: z.boolean(),
	welcomeText: z.string(),
})

/** CNV-4: the language picked from the widget menu; later replies use it. */
export const SetCustomerLanguageRequestSchema = z.object({
	language: CustomerLanguageSchema,
})

export const CustomerSessionLanguageSchema = z.object({
	language: CustomerLanguageSchema,
})

export const CustomerChatRequestSchema = z.object({
	query: z.string().trim().min(1).max(4000),
	intent: z.literal("scam").optional(),
	/** Continue a conversation opened by the SAME session; omitted -> new. */
	conversationId: z.string().uuid().optional(),
})

export const EndCustomerConversationRequestSchema = z.object({
	conversationId: z.string().uuid(),
})

export const EndCustomerConversationResponseSchema = z.object({
	resolvedByAi: z.boolean(),
})

export const SubmitCustomerFeedbackRequestSchema = z.object({
	conversationId: z.string().uuid(),
	rating: z.enum(["yes", "no"]),
	comment: z.string().trim().max(2000).optional(),
})

export const SubmitCustomerFeedbackResponseSchema = z.object({
	saved: z.literal(true),
	personOffered: z.boolean(),
})

export const RequestPersonAfterFeedbackRequestSchema = z.object({
	conversationId: z.string().uuid(),
})

export const RequestPersonAfterFeedbackResponseSchema = z.object({
	id: z.string().uuid(),
	conversationId: z.string().uuid(),
	status: z.enum(["queued", "claimed", "contact_captured"]),
	createdAt: z.string().datetime(),
})

/**
 * One approved Knowledge Article an answer drew on (CNV-1 AC1: the customer
 * sees article TITLES, not internal document ids).
 */
export const CustomerAnswerSourceSchema = z.object({
	articleId: z.string().uuid(),
	title: z.string(),
})

export const ScamRiskLevelSchema = z.enum(["low", "medium", "high", "uncertain"])

export const SCAM_SCREENSHOT_MAX_BYTES = 5 * 1024 * 1024
export const SCAM_SCREENSHOT_MIME_TYPES = ["image/png", "image/jpeg"] as const

export const CustomerAnswerSchema = z.object({
	answer: z.string(),
	conversationId: z.string().uuid(),
	messageId: z.string().uuid(),
	/** Titles of the approved articles the answer used; empty on a refusal. */
	sources: z.array(CustomerAnswerSourceSchema),
	citations: z.array(ChatCitationSchema),
	answerKind: CustomerAnswerKindSchema,
	/** True for the grounded "I don't have that information" (AC2). */
	isIDontKnow: z.boolean(),
	scamAssessment: z
		.object({
			riskLevel: ScamRiskLevelSchema,
			indicators: z.array(z.string()),
			confidence: z.number().min(0).max(1),
		})
		.optional(),
	scamSubmissionId: z.uuid().optional(),
	matchedScamPatternId: z.uuid().optional(),
})

export const AgentModeResultSchema = z.object({
	agentMode: z.literal(true),
	conversationId: z.string().uuid(),
	messageId: z.string().uuid(),
})

export const CustomerChatResultSchema = z.union([CustomerAnswerSchema, AgentModeResultSchema])

export const CustomerScreenshotResultSchema = z.union([
	CustomerAnswerSchema,
	AgentModeResultSchema.extend({
		status: z.enum(["queued", "claimed", "contact_captured"]).optional(),
	}),
	z.object({ unreadable: z.literal(true), message: z.string() }),
])

// ============================================================================
// TYPES
// ============================================================================

export type CustomerChannelCode = z.infer<typeof CustomerChannelCodeSchema>
export type CustomerLanguage = z.infer<typeof CustomerLanguageSchema>
export type CustomerAnswerKind = z.infer<typeof CustomerAnswerKindSchema>
export type StartCustomerSessionRequest = z.infer<typeof StartCustomerSessionRequestSchema>
export type CustomerSession = z.infer<typeof CustomerSessionSchema>
export type CustomerChatRequest = z.infer<typeof CustomerChatRequestSchema>
export type EndCustomerConversationRequest = z.infer<typeof EndCustomerConversationRequestSchema>
export type EndCustomerConversationResponse = z.infer<typeof EndCustomerConversationResponseSchema>
export type SubmitCustomerFeedbackRequest = z.infer<typeof SubmitCustomerFeedbackRequestSchema>
export type SubmitCustomerFeedbackResponse = z.infer<typeof SubmitCustomerFeedbackResponseSchema>
export type RequestPersonAfterFeedbackRequest = z.infer<
	typeof RequestPersonAfterFeedbackRequestSchema
>
export type RequestPersonAfterFeedbackResponse = z.infer<
	typeof RequestPersonAfterFeedbackResponseSchema
>
export type SetCustomerLanguageRequest = z.infer<typeof SetCustomerLanguageRequestSchema>
export type CustomerSessionLanguage = z.infer<typeof CustomerSessionLanguageSchema>
export type CustomerAnswerSource = z.infer<typeof CustomerAnswerSourceSchema>
export type CustomerAnswer = z.infer<typeof CustomerAnswerSchema>
export type CustomerScreenshotResult = z.infer<typeof CustomerScreenshotResultSchema>
export type CustomerChannelStatus = z.infer<typeof CustomerChannelStatusSchema>
