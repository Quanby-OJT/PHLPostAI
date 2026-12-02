import { Injectable, Logger } from "@nestjs/common"

import { integrationLog, type IntegrationDirection, type IntegrationOutcome } from "@repo/db/schema"

import { db } from "@/common/database/database.client"

export interface IntegrationLogEntry {
	connectorCode: string
	direction: IntegrationDirection
	endpoint: string
	outcome: IntegrationOutcome
	latencyMs: number
	error?: string | null
}

const MAX_ERROR_LENGTH = 300
/** Anything that could be a tracking number, account number, email or phone in an error message. */
const PERSONAL_DATA =
	/[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.\p{L}{2,}|\b(?=(?:[A-Z-]*\d){6})[A-Z0-9-]{8,}\b/giu

export function sanitizeIntegrationError(message: string): string {
	return message.replace(PERSONAL_DATA, "[redacted]").slice(0, MAX_ERROR_LENGTH)
}

/**
 * The only writer of `integration_log` (DOMAIN-MODEL). Insert-only, no payload bodies.
 * A failed write is logged and never fails the call it describes.
 */
@Injectable()
export class IntegrationLogService {
	private readonly logger = new Logger(IntegrationLogService.name)

	async record(entry: IntegrationLogEntry): Promise<void> {
		try {
			await db.insert(integrationLog).values({
				connectorCode: entry.connectorCode,
				direction: entry.direction,
				endpoint: entry.endpoint,
				outcome: entry.outcome,
				latencyMs: Math.max(0, Math.round(entry.latencyMs)),
				error: entry.error ? sanitizeIntegrationError(entry.error) : null,
			})
		} catch (error) {
			this.logger.warn(
				`Integration log write failed: ${error instanceof Error ? error.message : "unknown error"}`
			)
		}
	}
}
