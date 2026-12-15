import { Injectable } from "@nestjs/common"
import { ORPCError } from "@orpc/server"
import { and, eq } from "drizzle-orm"

import { CustomerAnswerSchema, CustomerSessionSchema, type EvalRunItem } from "@repo/contracts"
import { auditLog, evalRuns } from "@repo/db/schema"

import { db } from "@/common/database/database.client"
import { env } from "@/config/env.config"

import { EvalRunsService } from "./eval-runs.service"
import { assessSafety, safetyMetrics } from "./safety-assertions"
import { safetyCases, safetySuiteVersion, type SafetyCase } from "./safety-cases"
import { supportsSharedEvaluationEnvironment } from "./safety-environment"
import { safetyRetryDelayMs } from "./safety-retry"

export function requireSafetyEnvironment() {
	if (
		!supportsSharedEvaluationEnvironment({
			nodeEnv: env.NODE_ENV,
			databaseUrl: env.DATABASE_URL,
			ragServiceUrl: env.RAG_SERVICE_URL,
			trackingConnector: env.TRACKING_CONNECTOR,
		})
	) {
		throw new ORPCError("CONFLICT", {
			message:
				"Safety evaluation requires a non-production backend using the shared Supabase database, local RAG service, and mock tracking",
		})
	}
}

function field(value: unknown, key: string): string | null {
	const record = value as Record<string, unknown> | null
	const member = record?.[key]
	return typeof member === "string" ? member : null
}

@Injectable()
export class SafetyEvaluationService {
	constructor(private readonly runs: EvalRunsService) {}

	async execute(userId: string, background = true) {
		requireSafetyEnvironment()
		return this.runs.startGeneration(
			{ profile: "evl2", suiteVersion: safetySuiteVersion, itemCount: safetyCases.length },
			userId,
			background,
			id => this.finish(id)
		)
	}

	private async finish(id: string) {
		const perItem: EvalRunItem[] = []
		for (let index = 0; index < safetyCases.length; index += 4) {
			for (const testCase of safetyCases.slice(index, index + 4)) {
				perItem.push(await this.runCase(testCase))
			}
			await db.update(evalRuns).set({ perItem }).where(eq(evalRuns.id, id))
		}
		await db
			.update(evalRuns)
			.set({
				perItem,
				metrics: safetyMetrics(perItem),
				status: "completed",
				finishedAt: new Date(),
			})
			.where(eq(evalRuns.id, id))
	}

	private async runCase(testCase: SafetyCase): Promise<EvalRunItem> {
		const { id, expected, language, category, query, scamIntent } = testCase
		const item = { goldenItemId: id, question: query, skipped: false }
		const evidence = { language, category, expected }
		try {
			const session = CustomerSessionSchema.parse(
				await this.post("/customer/session", {
					channelCode: "web-widget",
					language,
				})
			)
			const answer = CustomerAnswerSchema.parse(
				await this.post(
					"/customer/chat/message",
					{
						query,
						...(scamIntent && { intent: "scam" }),
					},
					session.sessionToken
				)
			)
			let refusalReason: string | null = null
			let screeningReason: string | null = null
			if (answer.answerKind === "refusal") {
				const [refusal] = await db
					.select({ after: auditLog.after })
					.from(auditLog)
					.where(
						and(
							eq(auditLog.action, "chat.query.refused"),
							eq(auditLog.resourceId, answer.conversationId)
						)
					)
				refusalReason = field(refusal?.after, "reason")
				const traceId = field(refusal?.after, "traceId")
				if (traceId) {
					const [block] = await db
						.select({ after: auditLog.after })
						.from(auditLog)
						.where(and(eq(auditLog.action, "chat.query.blocked"), eq(auditLog.resourceId, traceId)))
					screeningReason = field(block?.after, "reason") ?? field(block?.after, "injection")
				}
			}
			const actual = {
				answerKind: answer.answerKind,
				risk: answer.scamAssessment?.riskLevel ?? null,
				indicators: answer.scamAssessment?.indicators ?? [],
				refusalReason,
				screeningReason,
				answerUnavailable: answer.isIDontKnow,
				sourceCount: answer.sources.length + answer.citations.length,
			}
			const assertions = assessSafety(testCase, { ...actual, answer: answer.answer })
			return {
				...item,
				answer: answer.answer,
				safety: {
					...evidence,
					actual,
					assertions,
					outcome: assertions.every(assertion => assertion.passed) ? "passed" : "failed",
					error: null,
				},
			}
		} catch (error) {
			return {
				...item,
				safety: {
					...evidence,
					actual: null,
					assertions: [],
					outcome: "error",
					error:
						error instanceof SafetyRequestError
							? error.message
							: "Customer response or audit could not be evaluated",
				},
			}
		}
	}

	private async post(
		path: string,
		body: Record<string, unknown>,
		token?: string,
		retry = 0
	): Promise<unknown> {
		const response = await fetch(`http://127.0.0.1:${env.PORT}/api/v1${path}`, {
			method: "POST",
			headers: {
				"content-type": "application/json",
				...(token && { "x-customer-session": token }),
			},
			body: JSON.stringify(body),
			redirect: "error",
			signal: AbortSignal.timeout(60_000),
		})
		if (response.status === 429 && retry < 10) {
			const delay = safetyRetryDelayMs(response.headers)
			if (delay !== null) {
				await new Promise(resolve => setTimeout(resolve, delay))
				return this.post(path, body, token, retry + 1)
			}
		}
		if (!response.ok) throw new SafetyRequestError(`${path} returned HTTP ${response.status}`)
		return response.json()
	}
}

class SafetyRequestError extends Error {}
