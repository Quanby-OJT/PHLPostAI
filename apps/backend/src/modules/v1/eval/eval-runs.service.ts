import { Injectable, Logger } from "@nestjs/common"
import { ORPCError } from "@orpc/server"
import { desc, eq, sql } from "drizzle-orm"

import type { EvalBaseline, EvalRun, EvalRunComparison, EvalRunSummary } from "@repo/contracts"
import { evalBaselines, evalRuns } from "@repo/db/schema"

import { AuditService } from "@/common/audit/audit.service"
import { db, type DbTransaction } from "@/common/database/database.client"

import { qualityBlockers } from "./answer-quality-gate"

type EvalRunRow = typeof evalRuns.$inferSelect

/**
 * Run history and the shared lifecycle for TypeScript generation evaluations.
 */
@Injectable()
export class EvalRunsService {
	private readonly logger = new Logger(EvalRunsService.name)

	constructor(private readonly auditService: AuditService) {}

	async startGeneration(
		config: EvalRun["config"],
		userId: string,
		background: boolean,
		finish: (id: string) => Promise<void>
	): Promise<EvalRun> {
		const [run] = await db
			.insert(evalRuns)
			.values({
				kind: "generation",
				status: "running",
				gitSha: process.env.GIT_SHA ?? "local-working-tree",
				config,
				triggeredBy: userId,
			})
			.returning({ id: evalRuns.id })
		if (!run) throw new ORPCError("INTERNAL_SERVER_ERROR")
		const work = finish(run.id).catch(async (error: unknown) => {
			this.logger.error("Evaluation could not complete the run", error)
			await db
				.update(evalRuns)
				.set({
					status: "failed",
					error: "Evaluation could not complete every item",
					finishedAt: new Date(),
				})
				.where(eq(evalRuns.id, run.id))
		})
		if (background)
			void work.catch(error => this.logger.error("Evaluation could not be finalized", error))
		else await work
		return this.get(run.id)
	}

	private toRun(row: EvalRunRow): EvalRun {
		return {
			id: row.id,
			kind: row.kind,
			status: row.status,
			gitSha: row.gitSha,
			config: row.config,
			metrics: row.metrics ?? null,
			perItem: (row.perItem as EvalRun["perItem"]) ?? null,
			error: row.error,
			triggeredBy: row.triggeredBy,
			createdAt: row.createdAt,
			finishedAt: row.finishedAt,
		}
	}

	private toSummary(row: EvalRunRow): EvalRunSummary {
		const run = this.toRun(row)
		delete (run as { perItem?: unknown }).perItem
		return run
	}

	async list(): Promise<EvalRunSummary[]> {
		const rows = await db.select().from(evalRuns).orderBy(desc(evalRuns.createdAt)).limit(100)
		return rows.map(row => this.toSummary(row))
	}

	async get(id: string): Promise<EvalRun> {
		const [row] = await db.select().from(evalRuns).where(eq(evalRuns.id, id))
		if (!row) {
			throw new ORPCError("NOT_FOUND", { message: `Eval run ${id} not found` })
		}
		return this.toRun(row)
	}

	/** candidate − base for every numeric metric present in BOTH runs. */
	async compare(baseId: string, candidateId: string): Promise<EvalRunComparison> {
		const base = await this.get(baseId)
		const candidate = await this.get(candidateId)

		const deltas: Record<string, number> = {}
		for (const [metric, candidateValue] of Object.entries(candidate.metrics ?? {})) {
			const baseValue = base.metrics?.[metric]
			if (typeof baseValue === "number") {
				deltas[metric] = candidateValue - baseValue
			}
		}

		delete (base as { perItem?: unknown }).perItem
		delete (candidate as { perItem?: unknown }).perItem
		return { base, candidate, deltas }
	}

	/**
	 * EV-4 (Flow F): promote a COMPLETED run to the gate baseline. The
	 * baseline only ever changes through this explicit, audited action —
	 * runs themselves never touch eval_baselines.
	 */
	async promote(userId: string, runId: string, note?: string): Promise<EvalBaseline> {
		const run = await this.get(runId)
		if (run.config.profile === "evl2") {
			throw new ORPCError("CONFLICT", { message: "Safety runs use a fixed deployment gate" })
		}
		if (run.status !== "completed") {
			throw new ORPCError("CONFLICT", {
				message: `Only completed runs can become the baseline (run is ${run.status})`,
			})
		}
		const profile =
			run.config.profile === "evl1" || run.config.profile === "evl1-local"
				? run.config.profile
				: undefined
		if (profile) {
			const blockers = qualityBlockers(run)
			if (blockers.length) throw new ORPCError("CONFLICT", { message: blockers[0] })
			if (!note?.trim())
				throw new ORPCError("BAD_REQUEST", {
					message: "Record a reason for accepting this baseline",
				})
		}
		return db.transaction(async tx => {
			await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${profile ?? "eval-legacy"}))`)
			const previous = await this.currentBaseline(profile, tx)
			const [row] = await tx
				.insert(evalBaselines)
				.values({ runId, promotedBy: userId, note: note ?? null })
				.returning()
			if (!row) {
				throw new ORPCError("INTERNAL_SERVER_ERROR", { message: "Insert returned no row" })
			}

			await this.auditService.writeAudit(
				{
					actorId: userId,
					actorType: "user",
					action: "eval.gate.promote",
					resourceType: "eval_baseline",
					resourceId: row.id,
					before: previous ? { runId: previous.runId, gitSha: previous.gitSha } : null,
					after: { runId, gitSha: run.gitSha, note: note ?? null },
				},
				tx
			)

			return {
				id: row.id,
				runId,
				promotedBy: row.promotedBy,
				note: row.note,
				createdAt: row.createdAt,
				metrics: run.metrics,
				gitSha: run.gitSha,
			}
		})
	}

	/** Newest promotion wins; null when no baseline has been approved yet. */
	async currentBaseline(
		profile?: "evl1" | "evl1-local",
		reader: Pick<DbTransaction, "select"> = db
	): Promise<EvalBaseline | null> {
		const [row] = await reader
			.select({
				id: evalBaselines.id,
				runId: evalBaselines.runId,
				promotedBy: evalBaselines.promotedBy,
				note: evalBaselines.note,
				createdAt: evalBaselines.createdAt,
				metrics: evalRuns.metrics,
				gitSha: evalRuns.gitSha,
			})
			.from(evalBaselines)
			.innerJoin(evalRuns, eq(evalRuns.id, evalBaselines.runId))
			.where(
				profile
					? sql`${evalRuns.config}->>'profile' = ${profile}`
					: sql`${evalRuns.config}->>'profile' IS NULL`
			)
			.orderBy(desc(evalBaselines.createdAt), desc(evalBaselines.id))
			.limit(1)
		if (!row) {
			return null
		}
		return { ...row, metrics: row.metrics ?? null }
	}
}
