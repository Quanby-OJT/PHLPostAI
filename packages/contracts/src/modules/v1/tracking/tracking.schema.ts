import { z } from "zod"

/** Status Explanations (TRK-2, DOMAIN-MODEL `status_explanations`, Flow B step 4). */

const DateSchema = z
	.union([z.date(), z.string()])
	.transform(val => (typeof val === "string" ? new Date(val) : val))

export const EXPLANATION_LANGUAGES = ["en", "fil", "ceb", "ilo"] as const
export const ExplanationLanguageSchema = z.enum(EXPLANATION_LANGUAGES)

export const StatusCodeSchema = z
	.string()
	.trim()
	.transform(value => value.toUpperCase())
	.pipe(z.string().regex(/^[A-Z0-9][A-Z0-9_]{1,59}$/, "Use a status code such as HELD_AT_CUSTOMS"))

export const StatusExplanationSchema = z.object({
	id: z.string().uuid(),
	statusCode: z.string(),
	language: ExplanationLanguageSchema,
	explanation: z.string(),
	nextSteps: z.string().nullable(),
	isActive: z.boolean(),
	createdAt: DateSchema,
	updatedAt: DateSchema,
})

export const SaveStatusExplanationRequestSchema = z.object({
	statusCode: StatusCodeSchema,
	language: ExplanationLanguageSchema,
	explanation: z
		.string()
		.trim()
		.min(1, "Explanation is required")
		.max(2000, "Explanation is too long"),
	nextSteps: z
		.string()
		.trim()
		.max(2000, "Next steps are too long")
		.nullish()
		.transform(value => (value ? value : null)),
})

export const StatusExplanationIdSchema = z.object({ id: z.string().uuid() })

export const NeededExplanationSchema = z.object({
	statusCode: z.string(),
	language: ExplanationLanguageSchema,
	lookups: z.number().int().nonnegative(),
	lastSeenAt: DateSchema,
})

export type StatusExplanation = z.infer<typeof StatusExplanationSchema>
export type SaveStatusExplanationRequest = z.infer<typeof SaveStatusExplanationRequestSchema>
export type NeededExplanation = z.infer<typeof NeededExplanationSchema>
export type ExplanationLanguage = z.infer<typeof ExplanationLanguageSchema>

/** Tracking connectors (TRK-3, DOMAIN-MODEL `assistant_settings` key `tracking_connector`). */

/** Names a secret in the secret store or environment; the secret itself is never stored or shown. */
export const CredentialsReferenceSchema = z
	.string()
	.trim()
	.regex(/^[A-Z][A-Z0-9_]{2,63}$/, "Use a secret name such as TRACKING_PHLPOST_API_KEY")

export const TrackingConnectorSettingsSchema = z.object({
	activeConnector: z
		.string()
		.trim()
		.regex(/^[a-z0-9][a-z0-9-]{1,39}$/, "Use a connector code such as mock"),
	timeoutMs: z.number().int().min(500).max(30000),
	credentialsRef: CredentialsReferenceSchema.nullable(),
	breakerWaitSeconds: z.number().int().min(10).max(3600),
	cacheSeconds: z.number().int().min(0).max(300),
})

export const UpdateTrackingConnectorSettingsRequestSchema = TrackingConnectorSettingsSchema.extend({
	credentialsRef: CredentialsReferenceSchema.nullish()
		.or(z.literal(""))
		.transform(value => (value ? value : null)),
})

export const BREAKER_STATES = ["closed", "open", "half_open"] as const
export const BreakerStateSchema = z.enum(BREAKER_STATES)

export const ConnectorHealthSchema = z.object({
	code: z.string(),
	active: z.boolean(),
	breaker: BreakerStateSchema,
	consecutiveFailures: z.number().int().nonnegative(),
	openedAt: DateSchema.nullable(),
	calls: z.number().int().nonnegative(),
	successRate: z.number().min(0).max(1).nullable(),
	medianLatencyMs: z.number().nonnegative().nullable(),
	p95LatencyMs: z.number().nonnegative().nullable(),
	lastError: z.object({ message: z.string(), at: DateSchema }).nullable(),
})

export const TrackingConnectorsOverviewSchema = z.object({
	windowHours: z.number().int().positive(),
	settings: TrackingConnectorSettingsSchema,
	connectors: z.array(ConnectorHealthSchema),
})

export type TrackingConnectorSettings = z.infer<typeof TrackingConnectorSettingsSchema>
export type UpdateTrackingConnectorSettingsRequest = z.infer<
	typeof UpdateTrackingConnectorSettingsRequestSchema
>
export type BreakerState = z.infer<typeof BreakerStateSchema>
export type ConnectorHealth = z.infer<typeof ConnectorHealthSchema>
export type TrackingConnectorsOverview = z.infer<typeof TrackingConnectorsOverviewSchema>
