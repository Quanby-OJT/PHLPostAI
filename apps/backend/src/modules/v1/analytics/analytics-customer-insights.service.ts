import { Injectable, Logger } from "@nestjs/common"
import { Cron } from "@nestjs/schedule"
import { randomUUID } from "node:crypto"
import { and, desc, eq, gte, inArray, lt, sql } from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"

import type { AnalyticsDashboardFilters } from "@repo/contracts"
import { conversations, feedback, interactionEvents, messages } from "@repo/db/schema"

import { db } from "@/common/database/database.client"
import { AssistantSettingsService } from "@/modules/v1/assistant/assistant-settings.service"
import { RagGatewayService } from "@/modules/v1/corpus/rag-gateway.service"

import {
	closestMatch,
	clusterQuestions,
	type EmbeddedQuestion,
} from "../knowledge/knowledge-gaps.clustering"
import { EventService } from "./event.service"

const JOB_PRINCIPAL = "analytics-sentiment-job"
const RISE_SETTING = "analytics.trend_rise_percent"
const DEFAULT_RISE_PERCENT = 20
const MIN_RISING_CATEGORY_COUNT = 5
const ALLOWED_SENTIMENTS = ["positive", "neutral", "negative"] as const
const MAX_EMBED_TEXT_LENGTH = 2000
const EMBED_BATCH_SIZE = 200
const MAX_CONCERN_SAMPLES_PER_PERIOD = 200
const MAX_CONCERN_TEXTS_PER_REQUEST = MAX_CONCERN_SAMPLES_PER_PERIOD * 2

type ClosedConversation = {
	conversationId: string
	category: string | null
	language: string
	channelCode: string | null
	transcript: string | null
}

export function risingCategoryRows(
	current: readonly { category: string; count: number }[],
	previous: readonly { category: string; count: number }[],
	thresholdPercent: number,
	startDate: string
) {
	const prior = new Map(previous.map(row => [row.category, row.count]))
	return current
		.flatMap(row => {
			const previousCount = prior.get(row.category) ?? 0
			if (row.count < MIN_RISING_CATEGORY_COUNT || row.count <= previousCount) return []
			const changePercent =
				previousCount === 0 ? 100 : ((row.count - previousCount) / previousCount) * 100
			return changePercent > thresholdPercent
				? [{ category: row.category, count: row.count, previousCount, changePercent, startDate }]
				: []
		})
		.sort((a, b) => b.changePercent - a.changePercent)
}

function dateBounds(filters: AnalyticsDashboardFilters) {
	const start = new Date(`${filters.startDate}T00:00:00.000+08:00`)
	const end = new Date(`${filters.endDate}T00:00:00.000+08:00`)
	end.setUTCDate(end.getUTCDate() + 1)
	return { start, end }
}

function weekRange(now = new Date()) {
	const parts = new Intl.DateTimeFormat("en-US", {
		timeZone: "Asia/Manila",
		weekday: "short",
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	}).formatToParts(now)
	const values = Object.fromEntries(parts.map(part => [part.type, part.value]))
	const weekday = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(values.weekday ?? "Mon")
	const manilaToday = new Date(`${values.year}-${values.month}-${values.day}T00:00:00.000Z`)
	const mondayOffset = weekday === 0 ? -6 : 1 - weekday
	manilaToday.setUTCDate(manilaToday.getUTCDate() + mondayOffset)
	const currentStart = new Date(manilaToday)
	const previousStart = new Date(currentStart)
	previousStart.setUTCDate(previousStart.getUTCDate() - 7)
	return {
		startDate: currentStart.toISOString().slice(0, 10),
		currentStart: new Date(currentStart.getTime() - 8 * 60 * 60 * 1000),
		currentEnd: now,
		previousStart: new Date(previousStart.getTime() - 8 * 60 * 60 * 1000),
		previousEnd: new Date(now.getTime() - 7 * 86400000),
	}
}

function asRows<T>(result: { rows?: T[] } | T[]): T[] {
	return Array.isArray(result) ? result : (result.rows ?? [])
}

export function sentimentShares(rows: readonly { label: string; count: number }[]) {
	const total = rows.reduce((sum, row) => sum + Number(row.count), 0)
	return ALLOWED_SENTIMENTS.map(label => {
		const count = Number(rows.find(row => row.label === label)?.count ?? 0)
		return { label, count, share: total ? count / total : 0 }
	})
}

export function helpfulRatingShare(rows: readonly { rating: string; count: number }[]) {
	const total = rows.reduce((sum, row) => sum + Number(row.count), 0)
	if (!total) return null
	return Number(rows.find(row => row.rating === "yes")?.count ?? 0) / total
}

export function topConcernRows(
	current: readonly EmbeddedQuestion[],
	previous: readonly EmbeddedQuestion[]
) {
	const clusters = clusterQuestions([...current, ...previous])
	const counts = new Map(clusters.map(cluster => [cluster, { current: 0, previous: 0 }]))
	for (const question of current) {
		const cluster = closestMatch(
			question.vector,
			clusters.filter(
				candidate =>
					candidate.category === question.category && candidate.language === question.language
			)
		)
		if (cluster) counts.get(cluster)!.current += 1
	}
	for (const question of previous) {
		const cluster = closestMatch(
			question.vector,
			clusters.filter(
				candidate =>
					candidate.category === question.category && candidate.language === question.language
			)
		)
		if (cluster) counts.get(cluster)!.previous += 1
	}
	const topicIndexes = new Map<string, number>()
	return clusters
		.map(cluster => {
			const count = counts.get(cluster)!
			const topicKey = `${cluster.category}:${cluster.language}`
			const topicIndex = (topicIndexes.get(topicKey) ?? 0) + 1
			topicIndexes.set(topicKey, topicIndex)
			return {
				// Never return a representative customer question to dashboard viewers.
				topic: `${cluster.category} concern ${topicIndex} (${cluster.language})`,
				category: cluster.category,
				language: cluster.language,
				count: count.current,
				change: count.current - count.previous,
			}
		})
		.filter(row => row.count > 0)
		.sort((a, b) => b.count - a.count || a.topic.localeCompare(b.topic))
		.slice(0, 5)
}

export function concernPeriodBounds(filters: AnalyticsDashboardFilters) {
	const { start, end } = dateBounds(filters)
	const previousStart = new Date(start.getTime() - (end.getTime() - start.getTime()))
	return { currentStart: start, currentEnd: end, previousStart, previousEnd: start }
}

function parseEmbeddings(value: unknown, expected: number): number[][] {
	const embeddings = (value as { embeddings?: unknown } | null)?.embeddings
	if (
		!Array.isArray(embeddings) ||
		embeddings.length !== expected ||
		!embeddings.every(
			vector =>
				Array.isArray(vector) && vector.length > 0 && vector.every(item => typeof item === "number")
		)
	) {
		throw new Error("The embedding service returned an unexpected response")
	}
	return embeddings as number[][]
}

export async function embedConcernTexts(
	texts: readonly string[],
	embed: (batch: string[]) => Promise<unknown>,
	onUnavailable: (error: unknown) => void
): Promise<{ available: boolean; vectors: Map<string, number[]> }> {
	const vectors = new Map<string, number[]>()
	const boundedTexts = [...new Set(texts)].slice(0, MAX_CONCERN_TEXTS_PER_REQUEST)
	try {
		for (let startIndex = 0; startIndex < boundedTexts.length; startIndex += EMBED_BATCH_SIZE) {
			const batch = boundedTexts.slice(startIndex, startIndex + EMBED_BATCH_SIZE)
			const response = await embed(batch.map(text => text.slice(0, MAX_EMBED_TEXT_LENGTH)))
			parseEmbeddings(response, batch.length).forEach((vector, index) => {
				vectors.set(batch[index]!, vector)
			})
		}
		return { available: true, vectors }
	} catch (error) {
		onUnavailable(error)
		return { available: false, vectors: new Map() }
	}
}

@Injectable()
export class AnalyticsCustomerInsightsService {
	private readonly logger = new Logger(AnalyticsCustomerInsightsService.name)
	private running = false

	constructor(
		private readonly events: EventService,
		private readonly rag: RagGatewayService,
		private readonly settings: AssistantSettingsService
	) {}

	@Cron("0 2 * * *", { timeZone: "Asia/Manila", name: "analytics-sentiment-labels" })
	async scheduledSentimentLabeling(): Promise<void> {
		if (process.env.NODE_ENV === "test" || this.running) return
		this.running = true
		try {
			await this.labelClosedConversations()
		} catch (error) {
			this.logger.warn(
				`Sentiment labeling job failed: ${error instanceof Error ? error.message : "unknown"}`
			)
		} finally {
			this.running = false
		}
	}

	async labelClosedConversations(): Promise<{ labelled: number; failed: number }> {
		const result = await db.execute(sql`
			SELECT c.id AS "conversationId",
			       (SELECT m2.inquiry_category FROM messages m2
			        WHERE m2.conversation_id = c.id AND m2.role = 'user'
			        ORDER BY m2.turn_index DESC LIMIT 1) AS category,
			       cs.language AS language, cs.channel_code AS "channelCode",
			       left(string_agg(CASE WHEN m.role = 'user' THEN 'Customer: ' ELSE 'Assistant: ' END || m.content,
			                       E'\\n' ORDER BY m.turn_index), 12000) AS transcript
			FROM conversations c
			JOIN customer_sessions cs ON cs.id = c.customer_session_id
			JOIN messages m ON m.conversation_id = c.id
			WHERE c.status IN ('resolved_by_ai', 'resolved_by_agent', 'abandoned', 'contact_captured')
			  AND NOT EXISTS (
			    SELECT 1 FROM interaction_events e
			    WHERE e.conversation_id = c.id AND e.kind = 'sentiment_labelled'
			  )
			GROUP BY c.id, cs.language, cs.channel_code
			ORDER BY c.created_at
			LIMIT 500
		`)
		const pending = asRows<ClosedConversation>(result as unknown as { rows?: ClosedConversation[] })
		let labelled = 0
		let failed = 0
		for (const conversation of pending) {
			try {
				const sentiment = await this.rag.labelConversationSentiment({
					transcript: conversation.transcript ?? "",
					principal: JOB_PRINCIPAL,
					correlationId: randomUUID(),
				})
				if (!ALLOWED_SENTIMENTS.includes(sentiment)) throw new Error("Invalid sentiment")
				await this.events.record({
					conversationId: conversation.conversationId,
					kind: "sentiment_labelled",
					category:
						conversation.category && /^[a-z0-9][a-z0-9_-]{0,63}$/.test(conversation.category)
							? conversation.category
							: "other",
					language: conversation.language,
					channelCode: conversation.channelCode ?? "web-widget",
					payload: { sentiment },
				})
				labelled += 1
			} catch {
				failed += 1
				this.logger.warn(
					"Unable to label a closed conversation; it will be retried on the next run"
				)
			}
		}
		return { labelled, failed }
	}

	async getCustomerInsights(filters: AnalyticsDashboardFilters) {
		const { start, end } = dateBounds(filters)
		const concernBounds = concernPeriodBounds(filters)
		const sentimentRows = await db
			.select({
				label: sql<string>`${interactionEvents.payload}->>'sentiment'`,
				count: sql<number>`count(*)::int`,
			})
			.from(interactionEvents)
			.where(
				and(
					eq(interactionEvents.kind, "sentiment_labelled"),
					gte(interactionEvents.occurredAt, start),
					lt(interactionEvents.occurredAt, end)
				)
			)
			.groupBy(sql`${interactionEvents.payload}->>'sentiment'`)
		const sentiment = sentimentShares(sentimentRows)
		const queryConcernSamples = (from: Date, to: Date) => {
			const reply = alias(messages, "concern_reply")
			const question = alias(messages, "concern_question")
			return db
				.select({
					text: question.content,
					category: question.inquiryCategory,
					language: question.language,
					askedAt: reply.createdAt,
				})
				.from(reply)
				.innerJoin(
					question,
					and(
						eq(question.conversationId, reply.conversationId),
						eq(question.turnIndex, sql`${reply.turnIndex} - 1`),
						eq(question.sender, "customer")
					)
				)
				.where(
					and(
						eq(reply.sender, "assistant"),
						inArray(reply.answerKind, ["uncertain", "refusal"]),
						gte(reply.createdAt, from),
						lt(reply.createdAt, to),
						sql`length(trim(${question.content})) > 0`
					)
				)
				.orderBy(desc(reply.createdAt))
				.limit(MAX_CONCERN_SAMPLES_PER_PERIOD + 1)
		}
		const [ratingRows, currentSampleRows, previousSampleRows] = await Promise.all([
			db
				.select({ rating: feedback.rating, count: sql<number>`count(*)::int` })
				.from(feedback)
				.innerJoin(conversations, eq(feedback.conversationId, conversations.id))
				.where(and(gte(conversations.createdAt, start), lt(conversations.createdAt, end)))
				.groupBy(feedback.rating),
			queryConcernSamples(concernBounds.currentStart, concernBounds.currentEnd),
			queryConcernSamples(concernBounds.previousStart, concernBounds.previousEnd),
		])
		const helpfulShare = helpfulRatingShare(ratingRows)
		const concernsSampled =
			currentSampleRows.length > MAX_CONCERN_SAMPLES_PER_PERIOD ||
			previousSampleRows.length > MAX_CONCERN_SAMPLES_PER_PERIOD
		const currentSamples = currentSampleRows.slice(0, MAX_CONCERN_SAMPLES_PER_PERIOD)
		const previousSamples = previousSampleRows.slice(0, MAX_CONCERN_SAMPLES_PER_PERIOD)
		const allSamples = [...currentSamples, ...previousSamples]
		const { available: concernsAvailable, vectors } = await embedConcernTexts(
			allSamples.map(row => row.text),
			texts =>
				this.rag.embedGapQuestions({
					texts,
					principal: "analytics-customer-insights",
					permissions: ["analytics.dashboard.view"],
					correlationId: randomUUID(),
				}),
			error => {
				const cause = error instanceof Error ? `${error.name}: ${error.message}` : String(error)
				this.logger.error(`Customer concern embeddings unavailable: ${cause}`)
			}
		)
		const embedded = currentSamples.map(row => ({
			text: row.text,
			category: row.category ?? "other",
			language: row.language ?? "en",
			vector: vectors.get(row.text) ?? [],
		}))
		const previousEmbedded = previousSamples.map(row => ({
			text: row.text,
			category: row.category ?? "other",
			language: row.language ?? "en",
			vector: vectors.get(row.text) ?? [],
		}))
		const topConcerns = concernsAvailable ? topConcernRows(embedded, previousEmbedded) : []
		const { startDate, currentStart, currentEnd, previousStart, previousEnd } = weekRange()
		const [currentRows, previousRows] = await Promise.all([
			db
				.select({ category: interactionEvents.category, count: sql<number>`count(*)::int` })
				.from(interactionEvents)
				.where(
					and(
						eq(interactionEvents.kind, "message_received"),
						gte(interactionEvents.occurredAt, currentStart),
						lt(interactionEvents.occurredAt, currentEnd)
					)
				)
				.groupBy(interactionEvents.category),
			db
				.select({ category: interactionEvents.category, count: sql<number>`count(*)::int` })
				.from(interactionEvents)
				.where(
					and(
						eq(interactionEvents.kind, "message_received"),
						gte(interactionEvents.occurredAt, previousStart),
						lt(interactionEvents.occurredAt, previousEnd)
					)
				)
				.groupBy(interactionEvents.category),
		])
		const configured = await this.settings.getSettingValue(RISE_SETTING)
		const threshold =
			typeof configured === "number" && Number.isFinite(configured) && configured >= 0
				? configured
				: DEFAULT_RISE_PERCENT
		const risingCategories = risingCategoryRows(
			currentRows.flatMap(row =>
				row.category ? [{ category: row.category, count: Number(row.count) }] : []
			),
			previousRows.flatMap(row =>
				row.category ? [{ category: row.category, count: Number(row.count) }] : []
			),
			threshold,
			startDate
		)
		return {
			sentiment,
			helpfulRatingShare: helpfulShare,
			concernsAvailable,
			concernsSampled,
			topConcerns,
			risingCategories,
		}
	}
}
