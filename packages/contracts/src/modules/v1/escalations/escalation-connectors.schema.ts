import { z } from "zod"

const SecretReferenceSchema = z
	.string()
	.trim()
	.min(1)
	.max(100)
	.regex(/^[A-Z][A-Z0-9_]*$/, "Use the uppercase name of a secret-store entry")

export const UpdateWebhookConnectorSchema = z.object({
	enabled: z.boolean(),
	url: z.string().trim().url().max(2048),
	secretRef: SecretReferenceSchema,
})

export const UpdateEmailConnectorSchema = z.object({
	enabled: z.boolean(),
	to: z.string().trim().email().max(254),
})

export const HandoffConnectorSchema = z.discriminatedUnion("kind", [
	z.object({
		code: z.literal("webhook"),
		kind: z.literal("webhook"),
		enabled: z.boolean(),
		url: z.string(),
		secretRef: SecretReferenceSchema,
	}),
	z.object({
		code: z.literal("email"),
		kind: z.literal("email"),
		enabled: z.boolean(),
		to: z.string(),
	}),
])

export const HandoffConnectorsResponseSchema = z.object({
	connectors: z.array(HandoffConnectorSchema),
	recentDeliveries: z.array(
		z.object({
			id: z.string().uuid(),
			escalationId: z.string().uuid(),
			connectorCode: z.enum(["webhook", "email"]),
			status: z.enum(["queued", "delivering", "delivered", "failed"]),
			attempts: z.number().int().nonnegative(),
			externalRef: z.string().nullable(),
			lastError: z.string().nullable(),
			updatedAt: z.coerce.date(),
			reason: z.string(),
			escalationStatus: z.enum([
				"queued",
				"claimed",
				"resolved",
				"pushed_external",
				"contact_captured",
			]),
		})
	),
})

export const HandoffConnectorTestResponseSchema = z.object({
	ok: z.boolean(),
	statusCode: z.number().int().nullable(),
	message: z.string(),
})

export type HandoffConnector = z.infer<typeof HandoffConnectorSchema>
export type HandoffDelivery = z.infer<
	(typeof HandoffConnectorsResponseSchema)["shape"]["recentDeliveries"]
>[number]
export type HandoffConnectorsResponse = z.infer<typeof HandoffConnectorsResponseSchema>
export type HandoffConnectorTestResponse = z.infer<typeof HandoffConnectorTestResponseSchema>
