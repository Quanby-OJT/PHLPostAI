import { Injectable, Logger } from "@nestjs/common"
import { ORPCError } from "@orpc/server"

import {
	RETENTION_CLASSES,
	type RetentionAction,
	type RetentionClass,
	type RetentionPreview,
	type RetentionSettings,
} from "@repo/contracts"

import { AuditService } from "@/common/audit/audit.service"
import { retentionDb } from "@/common/database/retention-database.client"

import {
	parseRetentionSettings,
	RETENTION_BATCH_SIZE,
	RETENTION_HELD_LIST_LIMIT,
	RETENTION_MAX_BATCHES_PER_RUN,
	RETENTION_SETTINGS_KEY,
	retentionCutoff,
} from "./retention-policy"
import { RetentionRepository, type ClassStats } from "./retention.repository"

/** Audit actions (DOMAIN-MODEL, ADM-5). */
export const RETENTION_SETTINGS_UPDATED_ACTION = "retention.settings.update"
export const RETENTION_RUN_COMPLETED_ACTION = "retention.run.completed"
export const LEGAL_HOLD_UPDATED_ACTION = "conversations.legal_hold.updated"

export type RetentionOutcome = "recorded" | "skipped" | "failed"

export interface RetentionClassResult {
	class: RetentionClass
	action: RetentionAction
	periodDays: number | null
	outcome: RetentionOutcome
	cutoff: Date | null
	removed: number
	/** Screenshots removed with their submissions (scam_submissions only). */
	images: number
	held: number
	from: Date | null
	to: Date | null
	batches: number
	partial: boolean
	/** Held Conversations listed for this run (the `conversations` class only). */
	heldConversationIds: string[]
}

export interface RetentionRunResult {
	ranAt: Date
	classes: RetentionClassResult[]
}

function earliest(current: Date | null, candidate: Date): Date {
	return current === null || candidate < current ? candidate : current
}

function latest(current: Date | null, candidate: Date): Date {
	return current === null || candidate > current ? candidate : current
}

/**
 * Retention settings, the dry-run preview, the daily run and the legal hold (ADM-5,
 * Flow G). The run is per class and per batch, and each class's Audit Entry is
 * written after its batches. A class that fails is audited as `failed`, and the
 * other classes still run.
 */
@Injectable()
export class RetentionService {
	private readonly logger = new Logger(RetentionService.name)

	constructor(
		private readonly repository: RetentionRepository,
		private readonly auditService: AuditService
	) {}

	/** The stored periods, or the defaults (every class unset) when none are saved. */
	async getSettings(): Promise<RetentionSettings> {
		return parseRetentionSettings(await this.repository.readSettingsValue())
	}

	/** Replaces all three periods and writes the old and new values to the audit log, in one transaction. */
	async updateSettings(
		input: RetentionSettings,
		actor: { userId: string }
	): Promise<RetentionSettings> {
		return this.repository.transaction(async tx => {
			const before = parseRetentionSettings(await this.repository.readSettingsValue(tx))
			await this.repository.writeSettings(input, actor.userId, tx)
			await this.auditService.writeAudit(
				{
					actorId: actor.userId,
					actorType: "user",
					action: RETENTION_SETTINGS_UPDATED_ACTION,
					resourceType: "assistant_settings",
					resourceId: RETENTION_SETTINGS_KEY,
					before,
					after: input,
				},
				tx
			)
			return input
		})
	}

	/**
	 * What the next run would remove. Reads only: no write and no audit entry. Counts
	 * use the same predicates as the run, so the figures match what it would do.
	 */
	async preview(now: Date = new Date()): Promise<RetentionPreview> {
		const settings = await this.loadSettingsForJob()
		const classes: RetentionPreview["classes"] = []
		let heldConversationIds: string[] = []
		let heldConversationIdsTruncated = false

		for (const cls of RETENTION_CLASSES) {
			const { days, action } = settings[cls]
			if (days === null) {
				classes.push({
					class: cls,
					action,
					periodDays: null,
					cutoff: null,
					wouldRemove: 0,
					images: 0,
					from: null,
					to: null,
					held: 0,
				})
				continue
			}
			const cutoff = retentionCutoff(days, now)
			const eligible = await this.repository.countEligible(cls, action, cutoff, false)
			const held = await this.repository.countEligible(cls, action, cutoff, true)
			if (cls === "conversations" && held.count > 0) {
				heldConversationIds = await this.repository.listHeldConversationIds(
					cutoff,
					RETENTION_HELD_LIST_LIMIT
				)
				heldConversationIdsTruncated = held.count > heldConversationIds.length
			}
			classes.push({
				class: cls,
				action,
				periodDays: days,
				cutoff,
				wouldRemove: eligible.count,
				images: eligible.images,
				from: eligible.from,
				to: eligible.to,
				held: held.count,
			})
		}

		return {
			generatedAt: now,
			classes,
			heldConversationIds,
			heldConversationIdsTruncated,
		}
	}

	/**
	 * One daily run: every class, in order. Each class gets an Audit Entry with its
	 * outcome, date range and counts. An unset class is audited as `skipped` and
	 * touched not at all.
	 */
	async runOnce(now: Date = new Date()): Promise<RetentionRunResult> {
		const settings = await this.loadSettingsForJob()
		const classes: RetentionClassResult[] = []

		for (const cls of RETENTION_CLASSES) {
			const result = await this.runClass(cls, settings[cls], now)
			classes.push(result)
			await this.auditService.writeAudit(
				{
					actorId: null,
					actorType: "system",
					action: RETENTION_RUN_COMPLETED_ACTION,
					resourceType: "retention_class",
					resourceId: cls,
					after: {
						outcome: result.outcome,
						action: result.action,
						periodDays: result.periodDays,
						cutoff: result.cutoff,
						from: result.from,
						to: result.to,
						removed: result.removed,
						images: result.images,
						held: result.held,
						batches: result.batches,
						partial: result.partial,
						...(cls === "conversations" && { heldConversationIds: result.heldConversationIds }),
					},
				},
				retentionDb
			)
		}

		return { ranAt: now, classes }
	}

	/**
	 * Sets or clears the legal hold on one Conversation and audits it, in one
	 * transaction. A held Conversation is skipped by every run.
	 */
	async setLegalHold(
		conversationId: string,
		held: boolean,
		actor: { userId: string }
	): Promise<{ id: string; legalHold: boolean }> {
		return this.repository.transaction(async tx => {
			const before = await this.repository.findLegalHold(conversationId, tx)
			if (!before) throw new ORPCError("NOT_FOUND", { message: "Conversation not found" })
			await this.repository.setLegalHold(conversationId, held, tx)
			await this.auditService.writeAudit(
				{
					actorId: actor.userId,
					actorType: "user",
					action: LEGAL_HOLD_UPDATED_ACTION,
					resourceType: "conversations",
					resourceId: conversationId,
					before: { legalHold: before.legalHold },
					after: { legalHold: held },
				},
				tx
			)
			return { id: conversationId, legalHold: held }
		})
	}

	private async loadSettingsForJob(): Promise<RetentionSettings> {
		return parseRetentionSettings(await this.repository.readSettingsForJob())
	}

	/**
	 * Removes one class in batches. Progress is kept outside the `try`, so a failure
	 * partway through still reports the rows already changed.
	 */
	private async runClass(
		cls: RetentionClass,
		setting: RetentionSettings[RetentionClass],
		now: Date
	): Promise<RetentionClassResult> {
		const base = {
			class: cls,
			action: setting.action,
			periodDays: setting.days,
			heldConversationIds: [] as string[],
		}
		if (setting.days === null) {
			return {
				...base,
				outcome: "skipped",
				cutoff: null,
				removed: 0,
				images: 0,
				held: 0,
				from: null,
				to: null,
				batches: 0,
				partial: false,
			}
		}

		const cutoff = retentionCutoff(setting.days, now)
		let held: ClassStats = { count: 0, from: null, to: null, images: 0 }
		let removed = 0
		let images = 0
		let from: Date | null = null
		let to: Date | null = null
		let batches = 0
		let partial = false

		try {
			held = await this.repository.countEligible(cls, setting.action, cutoff, true)
			if (cls === "conversations" && held.count > 0) {
				base.heldConversationIds = await this.repository.listHeldConversationIds(
					cutoff,
					RETENTION_HELD_LIST_LIMIT
				)
			}

			for (;;) {
				if (batches >= RETENTION_MAX_BATCHES_PER_RUN) {
					partial = true
					break
				}
				const candidates = await this.repository.listEligible(
					cls,
					setting.action,
					cutoff,
					RETENTION_BATCH_SIZE
				)
				if (candidates.length === 0) break
				batches++
				const applied = await this.repository.applyBatch(
					cls,
					setting.action,
					candidates.map(candidate => candidate.id),
					cutoff,
					now
				)
				removed += applied.createdAt.length
				images += applied.images
				for (const createdAt of applied.createdAt) {
					from = earliest(from, createdAt)
					to = latest(to, createdAt)
				}
				// No progress or a short batch means nothing else is eligible right now.
				if (applied.createdAt.length === 0 || candidates.length < RETENTION_BATCH_SIZE) break
			}

			return {
				...base,
				outcome: "recorded",
				cutoff,
				removed,
				images,
				held: held.count,
				from,
				to,
				batches,
				partial,
			}
		} catch (error) {
			// Name only: the message can carry SQL parameters, which can include personal data.
			this.logger.error(
				`Retention run failed for class ${cls} after ${removed} removal(s)`,
				error instanceof Error ? error.name : "unknown"
			)
			return {
				...base,
				outcome: "failed",
				cutoff,
				removed,
				images,
				held: held.count,
				from,
				to,
				batches,
				partial: true,
			}
		}
	}
}
