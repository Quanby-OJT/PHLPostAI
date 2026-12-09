import { Injectable } from "@nestjs/common"
import { asc, eq, inArray } from "drizzle-orm"

import { conversations, customerSessions, messages } from "@repo/db/schema"

import { db } from "@/common/database/database.client"

/** Identifies the file (the access file and the customer's own download share one format). */
export const CUSTOMER_DATA_FORMAT = "phlpost-customer-data"
export const CUSTOMER_DATA_FORMAT_VERSION = 1

export interface SessionDataExport {
	body: Buffer
	conversationCount: number
	messageCount: number
}

/**
 * Builds one Customer Session's conversations as a JSON file (ADM-7, access request
 * and the customer's own download). Content is the stored masked form, which is what
 * PHLPost holds. No token, reference, hash, or internal routing field is included.
 * A missing session gives an empty file: the request is still answered.
 */
@Injectable()
export class SessionDataExportService {
	async build(
		customerSessionId: string | null,
		now: Date = new Date()
	): Promise<SessionDataExport> {
		const session = customerSessionId
			? (
					await db
						.select({ createdAt: customerSessions.createdAt, language: customerSessions.language })
						.from(customerSessions)
						.where(eq(customerSessions.id, customerSessionId))
						.limit(1)
				)[0]
			: undefined

		const conversationRows = customerSessionId
			? await db
					.select({
						id: conversations.id,
						status: conversations.status,
						createdAt: conversations.createdAt,
						anonymizedAt: conversations.anonymizedAt,
					})
					.from(conversations)
					.where(eq(conversations.customerSessionId, customerSessionId))
					.orderBy(asc(conversations.createdAt), asc(conversations.id))
			: []

		const conversationIds = conversationRows.map(row => row.id)
		const messageRows =
			conversationIds.length === 0
				? []
				: await db
						.select({
							conversationId: messages.conversationId,
							turnIndex: messages.turnIndex,
							sender: messages.sender,
							language: messages.language,
							content: messages.content,
							createdAt: messages.createdAt,
						})
						.from(messages)
						.where(inArray(messages.conversationId, conversationIds))
						.orderBy(asc(messages.turnIndex))

		const byConversation = new Map<string, typeof messageRows>()
		for (const row of messageRows) {
			const list = byConversation.get(row.conversationId) ?? []
			list.push(row)
			byConversation.set(row.conversationId, list)
		}

		const document = {
			format: CUSTOMER_DATA_FORMAT,
			formatVersion: CUSTOMER_DATA_FORMAT_VERSION,
			generatedAt: now.toISOString(),
			session: session
				? { startedAt: session.createdAt.toISOString(), language: session.language }
				: null,
			conversations: conversationRows.map(conversation => ({
				startedAt: conversation.createdAt.toISOString(),
				status: conversation.status,
				anonymized: conversation.anonymizedAt !== null,
				messages: (byConversation.get(conversation.id) ?? []).map(message => ({
					turn: message.turnIndex,
					sender: message.sender,
					language: message.language,
					sentAt: message.createdAt.toISOString(),
					content: message.content,
				})),
			})),
		}

		return {
			body: Buffer.from(JSON.stringify(document, null, 2), "utf8"),
			conversationCount: conversationRows.length,
			messageCount: messageRows.length,
		}
	}
}
