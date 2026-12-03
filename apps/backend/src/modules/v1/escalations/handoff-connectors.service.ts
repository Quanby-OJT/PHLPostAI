import { BadRequestException, Injectable, Logger } from "@nestjs/common"
import { Cron } from "@nestjs/schedule"
import { and, asc, desc, eq, isNull, lte, or } from "drizzle-orm"

import { authEnv } from "@repo/auth"
import { createTransport, sendMail } from "@repo/auth/mailer"
import {
	HandoffConnectorTestResponseSchema,
	UpdateEmailConnectorSchema,
	UpdateWebhookConnectorSchema,
} from "@repo/contracts"
import {
	conversations,
	customerSessions,
	escalations,
	handoffConnectors,
	handoffDeliveries,
	messages,
} from "@repo/db/schema"

import { AuditService } from "@/common/audit/audit.service"
import { db, type DbTransaction } from "@/common/database/database.client"
import {
	IntegrationLogService,
	sanitizeIntegrationError,
} from "@/common/integration-log/integration-log.service"

import { decryptEscalationContact } from "./contact-crypto"
import {
	MAX_DELIVERY_ATTEMPTS,
	retryDelayMs,
	safeDeliveryError,
	safeExternalReference,
	signWebhookPayload,
} from "./handoff-connectors.utils"

const BATCH_SIZE = 20
const REQUEST_TIMEOUT_MS = 10_000
const LEASE_MS = 30_000
const MAX_RESPONSE_BYTES = 8192

type ConnectorCode = "webhook" | "email"
type EscalationSummary = {
	escalationId: string
	conversationId: string
	reason: string
	category: string
	language: string
	transcriptUrl: string
	contact: string | null
}
type SendResult = { statusCode: number | null; externalRef: string | null }
type ConnectorConfig = { url: string; secretRef: string } | { to: string }

class ConnectorHttpError extends Error {
	constructor(readonly statusCode: number) {
		super(`Webhook returned HTTP ${statusCode}`)
	}
}

async function readBoundedJson(response: Response): Promise<unknown | null> {
	if (!response.body || !response.headers.get("content-type")?.includes("application/json"))
		return null
	const reader = response.body.getReader()
	const chunks: Uint8Array[] = []
	let size = 0
	try {
		while (true) {
			const { done, value } = await reader.read()
			if (done) break
			size += value.byteLength
			if (size > MAX_RESPONSE_BYTES) {
				await reader.cancel()
				return null
			}
			chunks.push(value)
		}
		const bytes = new Uint8Array(size)
		let offset = 0
		for (const chunk of chunks) {
			bytes.set(chunk, offset)
			offset += chunk.byteLength
		}
		return JSON.parse(new TextDecoder().decode(bytes)) as unknown
	} catch {
		return null
	} finally {
		reader.releaseLock()
	}
}

function safeEndpoint(connector: ConnectorConfig): string {
	if ("url" in connector) {
		try {
			const url = new URL(connector.url)
			return url.origin
		} catch {
			return "webhook"
		}
	}
	return "smtp"
}

function safeConfigForAudit(config: ConnectorConfig): ConnectorConfig {
	return "url" in config
		? { url: safeEndpoint(config), secretRef: config.secretRef }
		: { to: config.to }
}

function escapeHtml(value: string): string {
	return value.replace(/[&<>"']/g, character => {
		const entities: Record<string, string> = {
			"&": "&amp;",
			"<": "&lt;",
			">": "&gt;",
			'"': "&quot;",
			"'": "&#39;",
		}
		return entities[character] ?? character
	})
}

/** ESC-4 connector settings, signed deliveries, and durable retry worker. */
@Injectable()
export class HandoffConnectorsService {
	private readonly logger = new Logger(HandoffConnectorsService.name)
	private transporter: ReturnType<typeof createTransport> | undefined

	constructor(
		private readonly auditService: AuditService,
		private readonly integrationLog: IntegrationLogService
	) {}

	async list() {
		const rows = await db.select().from(handoffConnectors)
		const byCode = new Map(rows.map(row => [row.code, row]))
		const webhook = byCode.get("webhook")
		const email = byCode.get("email")
		return {
			connectors: [
				{
					code: "webhook" as const,
					kind: "webhook" as const,
					enabled: webhook?.isEnabled ?? false,
					url: String(webhook?.config.url ?? ""),
					secretRef: String(webhook?.config.secretRef ?? "PHLPOST_ESCALATION_WEBHOOK_SECRET"),
				},
				{
					code: "email" as const,
					kind: "email" as const,
					enabled: email?.isEnabled ?? false,
					to: String(email?.config.to ?? ""),
				},
			],
			recentDeliveries: await this.recentDeliveries(),
		}
	}

	async update(code: ConnectorCode, body: unknown, actorId: string) {
		const parsed =
			code === "webhook"
				? UpdateWebhookConnectorSchema.safeParse(body)
				: UpdateEmailConnectorSchema.safeParse(body)
		if (!parsed.success) {
			throw new BadRequestException(parsed.error.issues[0]?.message ?? "Invalid connector settings")
		}
		let config: ConnectorConfig
		if (code === "webhook") {
			const input = parsed.data as { enabled: boolean; url: string; secretRef: string }
			const url = new URL(input.url)
			if (url.username || url.password || url.search || url.hash) {
				throw new BadRequestException(
					"Webhook URL cannot contain credentials, query parameters, or a fragment"
				)
			}
			if (process.env.NODE_ENV === "production" && url.protocol !== "https:") {
				throw new BadRequestException("Webhook URLs must use HTTPS in production")
			}
			config = { url: url.toString(), secretRef: input.secretRef }
		} else {
			config = { to: (parsed.data as { enabled: boolean; to: string }).to }
		}

		const result = await db.transaction(async tx => {
			const [before] = await tx
				.select()
				.from(handoffConnectors)
				.where(eq(handoffConnectors.code, code))
				.limit(1)
			const kind = code
			const [after] = await tx
				.insert(handoffConnectors)
				.values({
					code,
					kind,
					config,
					isEnabled: parsed.data.enabled,
					updatedAt: new Date(),
				})
				.onConflictDoUpdate({
					target: handoffConnectors.code,
					set: { kind, config, isEnabled: parsed.data.enabled, updatedAt: new Date() },
				})
				.returning()
			await this.auditService.writeAudit(
				{
					actorId,
					actorType: "user",
					action: "escalations.connectors.updated",
					resourceType: "handoff_connector",
					resourceId: code,
					before: before
						? {
								kind: before.kind,
								enabled: before.isEnabled,
								config: safeConfigForAudit(before.config as ConnectorConfig),
							}
						: null,
					after: { kind, enabled: after?.isEnabled, config: safeConfigForAudit(config) },
				},
				tx
			)
			return after
		})
		return code === "webhook"
			? {
					code,
					kind: code,
					enabled: result?.isEnabled ?? false,
					url: String(result?.config.url ?? ""),
					secretRef: String(result?.config.secretRef ?? ""),
				}
			: {
					code,
					kind: code,
					enabled: result?.isEnabled ?? false,
					to: String(result?.config.to ?? ""),
				}
	}

	/** Called inside the escalation transaction so the outbox cannot miss a new handoff. */
	async enqueueForEscalation(tx: DbTransaction, escalationId: string): Promise<number> {
		const enabled = await tx
			.select({ code: handoffConnectors.code })
			.from(handoffConnectors)
			.where(eq(handoffConnectors.isEnabled, true))
		if (!enabled.length) return 0
		await tx
			.insert(handoffDeliveries)
			.values(enabled.map(connector => ({ escalationId, connectorCode: connector.code })))
			.onConflictDoNothing()
		return enabled.length
	}

	async test(code: ConnectorCode, actorId: string) {
		const connector = await this.getConnector(code)
		if (!connector || !connector.isEnabled) {
			return {
				ok: false,
				statusCode: null,
				message: "Save and enable this connector before testing.",
			}
		}
		const startedAt = Date.now()
		let statusCode: number | null = null
		let ok = false
		let message = "Test delivery failed."
		try {
			const result = await this.deliver(
				connector,
				{
					escalationId: "test",
					conversationId: "test",
					reason: "Test handoff",
					category: "other",
					language: "en",
					transcriptUrl: new URL("/escalations", authEnv.APP_WEB_URL).toString(),
					contact: null,
				},
				true
			)
			statusCode = result.statusCode
			ok = true
			message = "Test delivery completed."
		} catch (error) {
			if (error instanceof ConnectorHttpError) statusCode = error.statusCode
			else if (
				error &&
				typeof error === "object" &&
				"responseCode" in error &&
				typeof error.responseCode === "number"
			) {
				statusCode = error.responseCode
			}
			message = safeDeliveryError(error)
		}
		await this.integrationLog.record({
			connectorCode: code,
			direction: "outbound",
			endpoint: safeEndpoint(connector.config as ConnectorConfig),
			outcome: ok ? "success" : "error",
			latencyMs: Date.now() - startedAt,
			error: ok ? null : sanitizeIntegrationError(message),
		})
		await this.auditService.writeAudit({
			actorId,
			actorType: "user",
			action: "escalations.connector.tested",
			resourceType: "handoff_connector",
			resourceId: code,
			after: { ok, statusCode },
		})
		return HandoffConnectorTestResponseSchema.parse({ ok, statusCode, message })
	}

	@Cron("*/10 * * * * *")
	async processOutbox(): Promise<void> {
		try {
			const now = new Date()
			const batch = await db.transaction(async tx => {
				const due = await tx
					.select()
					.from(handoffDeliveries)
					.where(
						or(
							and(
								eq(handoffDeliveries.status, "queued"),
								lte(handoffDeliveries.nextAttemptAt, now)
							),
							and(
								eq(handoffDeliveries.status, "delivering"),
								or(isNull(handoffDeliveries.lockedUntil), lte(handoffDeliveries.lockedUntil, now))
							)
						)
					)
					.orderBy(asc(handoffDeliveries.nextAttemptAt), asc(handoffDeliveries.createdAt))
					.limit(BATCH_SIZE)
					.for("update", { skipLocked: true })
				for (const row of due) {
					await tx
						.update(handoffDeliveries)
						.set({
							status: "delivering",
							attempts: row.attempts + 1,
							lockedUntil: new Date(Date.now() + LEASE_MS),
							updatedAt: now,
						})
						.where(eq(handoffDeliveries.id, row.id))
				}
				return due.map(row => ({ ...row, attempts: row.attempts + 1 }))
			})
			for (const delivery of batch) await this.deliverQueued(delivery)
		} catch (error) {
			this.logger.error(
				"Failed to process helpdesk handoff outbox",
				error instanceof Error ? error.stack : undefined
			)
		}
	}

	private async deliverQueued(
		delivery: typeof handoffDeliveries.$inferSelect & { attempts: number }
	) {
		const connector = await this.getConnector(delivery.connectorCode as ConnectorCode)
		const startedAt = Date.now()
		try {
			if (!connector) throw new Error("Connector configuration was removed")
			const summary = await this.loadSummary(delivery.escalationId)
			if (!summary) throw new Error("Escalation no longer exists")
			const result = await this.deliver(connector, summary, false)
			await db
				.update(handoffDeliveries)
				.set({
					status: "delivered",
					externalRef: result.externalRef,
					lastError: null,
					lockedUntil: null,
					updatedAt: new Date(),
				})
				.where(eq(handoffDeliveries.id, delivery.id))
			await this.integrationLog.record({
				connectorCode: delivery.connectorCode,
				direction: "outbound",
				endpoint: safeEndpoint(connector.config as ConnectorConfig),
				outcome: "success",
				latencyMs: Date.now() - startedAt,
			})
			await this.markPushedExternal(delivery.escalationId)
		} catch (error) {
			const safeError = safeDeliveryError(error)
			const terminal = delivery.attempts >= MAX_DELIVERY_ATTEMPTS
			await db
				.update(handoffDeliveries)
				.set({
					status: terminal ? "failed" : "queued",
					nextAttemptAt: new Date(Date.now() + retryDelayMs(delivery.attempts)),
					lockedUntil: null,
					lastError: safeError,
					updatedAt: new Date(),
				})
				.where(eq(handoffDeliveries.id, delivery.id))
			await this.integrationLog.record({
				connectorCode: delivery.connectorCode,
				direction: "outbound",
				endpoint: connector ? safeEndpoint(connector.config as ConnectorConfig) : "unknown",
				outcome: "error",
				latencyMs: Date.now() - startedAt,
				error: safeError,
			})
			if (terminal) {
				await this.auditService.writeAudit({
					actorId: "system",
					actorType: "system",
					action: "escalations.connector.delivery_failed",
					resourceType: "handoff_delivery",
					resourceId: delivery.id,
					after: { escalationId: delivery.escalationId, connectorCode: delivery.connectorCode },
				})
			}
		}
	}

	private async markPushedExternal(escalationId: string): Promise<void> {
		await db.transaction(async tx => {
			const rows = await tx
				.select({ status: handoffDeliveries.status })
				.from(handoffDeliveries)
				.where(eq(handoffDeliveries.escalationId, escalationId))
			if (!rows.length || rows.some(row => row.status !== "delivered")) return
			const [current] = await tx
				.select({ status: escalations.status })
				.from(escalations)
				.where(eq(escalations.id, escalationId))
				.for("update")
			if (!current || !["queued", "contact_captured"].includes(current.status)) return
			await tx
				.update(escalations)
				.set({ status: "pushed_external", updatedAt: new Date() })
				.where(eq(escalations.id, escalationId))
			await this.auditService.writeAudit(
				{
					actorId: "system",
					actorType: "system",
					action: "escalations.pushed_external",
					resourceType: "escalation",
					resourceId: escalationId,
					before: { status: current.status },
					after: { status: "pushed_external" },
				},
				tx
			)
		})
	}

	private async loadSummary(escalationId: string): Promise<EscalationSummary | null> {
		const [row] = await db
			.select({
				escalationId: escalations.id,
				conversationId: escalations.conversationId,
				reason: escalations.reason,
				contact: escalations.contact,
				language: customerSessions.language,
			})
			.from(escalations)
			.innerJoin(conversations, eq(conversations.id, escalations.conversationId))
			.leftJoin(customerSessions, eq(customerSessions.id, conversations.customerSessionId))
			.where(eq(escalations.id, escalationId))
			.limit(1)
		if (!row) return null
		const [lastQuestion] = await db
			.select({ category: messages.inquiryCategory })
			.from(messages)
			.where(and(eq(messages.conversationId, row.conversationId), eq(messages.role, "user")))
			.orderBy(desc(messages.turnIndex))
			.limit(1)
		return {
			escalationId: row.escalationId,
			conversationId: row.conversationId,
			reason: row.reason,
			category: lastQuestion?.category ?? "other",
			language: row.language ?? "en",
			transcriptUrl: new URL(
				`/escalations?escalationId=${encodeURIComponent(row.escalationId)}`,
				authEnv.APP_WEB_URL
			).toString(),
			contact: row.contact ? decryptEscalationContact(row.contact) : null,
		}
	}

	private async recentDeliveries() {
		return db
			.select({
				id: handoffDeliveries.id,
				escalationId: handoffDeliveries.escalationId,
				connectorCode: handoffDeliveries.connectorCode,
				status: handoffDeliveries.status,
				attempts: handoffDeliveries.attempts,
				externalRef: handoffDeliveries.externalRef,
				lastError: handoffDeliveries.lastError,
				updatedAt: handoffDeliveries.updatedAt,
				reason: escalations.reason,
				escalationStatus: escalations.status,
			})
			.from(handoffDeliveries)
			.innerJoin(escalations, eq(escalations.id, handoffDeliveries.escalationId))
			.orderBy(desc(handoffDeliveries.updatedAt))
			.limit(20)
	}

	private async getConnector(code: ConnectorCode) {
		const [row] = await db
			.select()
			.from(handoffConnectors)
			.where(eq(handoffConnectors.code, code))
			.limit(1)
		return row
	}

	private async deliver(
		connector: typeof handoffConnectors.$inferSelect,
		summary: EscalationSummary,
		test: boolean
	): Promise<SendResult> {
		if (connector.kind === "webhook") {
			const config = connector.config as ConnectorConfig
			if (!("url" in config) || !("secretRef" in config))
				throw new Error("Webhook settings are incomplete")
			const secret = process.env[config.secretRef]
			if (!secret) throw new Error(`Secret-store entry ${config.secretRef} is not available`)
			const body = JSON.stringify({
				event: test ? "escalation.test" : "escalation.created",
				escalationId: summary.escalationId,
				reason: summary.reason,
				category: summary.category,
				language: summary.language,
				transcriptUrl: summary.transcriptUrl,
			})
			const signature = signWebhookPayload(body, secret)
			const response = await fetch(config.url, {
				method: "POST",
				redirect: "error",
				headers: {
					"content-type": "application/json",
					"x-phlpost-event": test ? "escalation.test" : "escalation.created",
					"x-phlpost-signature": signature,
				},
				body,
				signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
			})
			if (!response.ok) {
				await response.body?.cancel()
				throw new ConnectorHttpError(response.status)
			}
			let externalRef: string | null = safeExternalReference(
				response.headers.get("x-external-reference")
			)
			const result = await readBoundedJson(response)
			if (result && typeof result === "object") {
				const body = result as { externalRef?: unknown; id?: unknown }
				const value = typeof body.externalRef === "string" ? body.externalRef : body.id
				externalRef = safeExternalReference(value) ?? externalRef
			}
			return { statusCode: response.status, externalRef }
		}

		const config = connector.config as ConnectorConfig
		if (!("to" in config)) throw new Error("Email settings are incomplete")
		const contact = !test ? summary.contact : null
		const text = [
			test ? "This is a test escalation delivery." : "A customer has requested assistance.",
			`Reason: ${summary.reason}`,
			`Category: ${summary.category}`,
			`Language: ${summary.language}`,
			...(contact ? [`Customer-provided contact: ${contact}`] : []),
			`Transcript: ${summary.transcriptUrl}`,
		].join("\n")
		const html = text
			.split("\n")
			.map(line => `<p>${escapeHtml(line)}</p>`)
			.join("")
		this.transporter ??= createTransport({
			smtpHost: authEnv.SMTP_HOST,
			smtpPort: authEnv.SMTP_PORT,
			smtpUser: authEnv.SMTP_USER,
			smtpPass: authEnv.SMTP_PASS,
			smtpSecure: authEnv.SMTP_SECURE,
			nodeEnv: process.env.NODE_ENV,
		})
		const result = await sendMail(this.transporter, authEnv.MAIL_FROM, {
			to: config.to,
			subject: test ? "[TEST] PHLPost escalation connector" : "PHLPost customer escalation",
			text,
			html,
		})
		return { statusCode: result.responseCode, externalRef: null }
	}
}
