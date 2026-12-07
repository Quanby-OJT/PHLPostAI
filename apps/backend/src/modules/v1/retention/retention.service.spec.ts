import { ORPCError } from "@orpc/server"

import type { RetentionSettings } from "@repo/contracts"

import { keyValuesFromSettings, RETENTION_BATCH_SIZE, RETENTION_KEYS } from "./retention-policy"
import {
	LEGAL_HOLD_UPDATED_ACTION,
	RETENTION_RUN_COMPLETED_ACTION,
	RetentionService,
} from "./retention.service"

jest.mock("@repo/contracts", () =>
	jest.requireActual(
		"../../../../../../packages/contracts/src/modules/v1/retention/retention.schema.ts"
	)
)

// oRPC is ESM-only under Jest; a minimal stand-in carries the error code.
jest.mock("@orpc/server", () => ({
	ORPCError: class ORPCError extends Error {
		constructor(
			public readonly code: string,
			options?: { message?: string }
		) {
			super(options?.message)
		}
	},
}))

jest.mock("@/common/database/database.client", () => ({ db: {} }))
jest.mock("@/common/database/retention-database.client", () => ({
	retentionDb: {},
	retentionUsesOwnRole: false,
}))
jest.mock("@/common/audit/audit.service", () => ({ AuditService: class AuditService {} }))
jest.mock("@/modules/v1/assistant/assistant-settings.service", () => ({
	AssistantSettingsService: class AssistantSettingsService {},
}))
jest.mock("./retention.repository", () => ({ RetentionRepository: class RetentionRepository {} }))

const NOW = new Date("2026-12-02T00:00:00Z")
const DAY = 24 * 60 * 60 * 1000

const UNSET: RetentionSettings = {
	conversations: { days: null, action: "anonymize" },
	scam_submissions: { days: null, action: "anonymize" },
	escalation_contacts: { days: null, action: "anonymize" },
}

function settingsWith(patch: Partial<RetentionSettings>): RetentionSettings {
	return { ...UNSET, ...patch }
}

/** The stored key/value map the settings service would return for these settings. */
function storedValues(settings: RetentionSettings): Record<string, unknown> {
	const map: Record<string, unknown> = {}
	for (const entry of keyValuesFromSettings(settings)) map[entry.key] = entry.value
	return map
}

function makeRepository(overrides: Record<string, jest.Mock> = {}) {
	return {
		transaction: jest.fn(async (fn: (tx: unknown) => unknown) => fn({ tx: true })),
		findLegalHold: jest.fn(),
		setLegalHold: jest.fn().mockResolvedValue(undefined),
		countEligible: jest.fn().mockResolvedValue({ count: 0, from: null, to: null, images: 0 }),
		listEligible: jest.fn().mockResolvedValue([]),
		listHeldConversationIds: jest.fn().mockResolvedValue([]),
		applyBatch: jest.fn().mockResolvedValue({ createdAt: [], images: 0 }),
		...overrides,
	}
}

function makeSettings(settings: RetentionSettings) {
	return {
		getRetentionValues: jest.fn().mockResolvedValue(storedValues(settings)),
		updateRetentionSettings: jest.fn().mockResolvedValue(undefined),
	}
}

function makeAudit() {
	return { writeAudit: jest.fn().mockResolvedValue(undefined) }
}

function build(settings: RetentionSettings, repository = makeRepository(), audit = makeAudit()) {
	const settingsService = makeSettings(settings)
	const service = new RetentionService(
		repository as never,
		audit as never,
		settingsService as never
	)
	return { service, audit, repository, settingsService }
}

describe("RetentionService", () => {
	describe("runOnce", () => {
		it("removes nothing and audits every class as skipped when no period is set", async () => {
			const { service, audit, repository } = build(UNSET)

			const result = await service.runOnce(NOW)

			expect(repository.applyBatch).not.toHaveBeenCalled()
			expect(result.classes.map(item => item.outcome)).toEqual(["skipped", "skipped", "skipped"])
			expect(audit.writeAudit).toHaveBeenCalledTimes(3)
			for (const [entry] of audit.writeAudit.mock.calls) {
				expect(entry).toEqual(
					expect.objectContaining({
						actorType: "system",
						action: RETENTION_RUN_COMPLETED_ACTION,
						after: expect.objectContaining({ outcome: "skipped", removed: 0, images: 0 }),
					})
				)
			}
		})

		it("unlinks past-period conversations in batches and audits the range and counts", async () => {
			const oldest = new Date(NOW.getTime() - 40 * DAY)
			const newest = new Date(NOW.getTime() - 31 * DAY)
			const repository = makeRepository({
				countEligible: jest.fn(async (_cls, _action, _cutoff, held: boolean) =>
					held
						? { count: 1, from: null, to: null, images: 0 }
						: { count: 2, from: oldest, to: newest, images: 0 }
				),
				listEligible: jest
					.fn()
					.mockResolvedValueOnce([
						{ id: "c1", createdAt: oldest },
						{ id: "c2", createdAt: newest },
					])
					.mockResolvedValue([]),
				listHeldConversationIds: jest.fn().mockResolvedValue(["held-1"]),
				applyBatch: jest.fn().mockResolvedValue({ createdAt: [newest, oldest], images: 0 }),
			})
			const { service, audit } = build(
				settingsWith({ conversations: { days: 30, action: "anonymize" } }),
				repository
			)

			await service.runOnce(NOW)

			const cutoff = new Date(NOW.getTime() - 30 * DAY)
			expect(repository.applyBatch).toHaveBeenCalledWith(
				"conversations",
				"anonymize",
				["c1", "c2"],
				cutoff,
				NOW
			)
			expect(audit.writeAudit.mock.calls[0][0]).toEqual(
				expect.objectContaining({
					resourceType: "retention_class",
					resourceId: "conversations",
					after: expect.objectContaining({
						outcome: "recorded",
						removed: 2,
						held: 1,
						from: oldest,
						to: newest,
						cutoff,
						heldConversationIds: ["held-1"],
					}),
				})
			)
		})

		it("keeps going after a full batch and stops at an empty one", async () => {
			const full = Array.from({ length: RETENTION_BATCH_SIZE }, (_, index) => ({
				id: `c${index}`,
				createdAt: new Date(NOW.getTime() - 60 * DAY),
			}))
			const repository = makeRepository({
				listEligible: jest.fn().mockResolvedValueOnce(full).mockResolvedValue([]),
				applyBatch: jest
					.fn()
					.mockResolvedValue({ createdAt: full.map(item => item.createdAt), images: 0 }),
			})
			const { service, audit } = build(
				settingsWith({ conversations: { days: 30, action: "anonymize" } }),
				repository
			)

			await service.runOnce(NOW)

			expect(repository.applyBatch).toHaveBeenCalledTimes(1)
			expect(audit.writeAudit.mock.calls[0][0].after).toEqual(
				expect.objectContaining({ removed: RETENTION_BATCH_SIZE, batches: 1, partial: false })
			)
		})

		it("passes the delete action through for escalation contacts and audits it", async () => {
			const created = new Date(NOW.getTime() - 60 * DAY)
			const repository = makeRepository({
				listEligible: jest.fn(async (cls: string) =>
					cls === "escalation_contacts" ? [{ id: "e1", createdAt: created }] : []
				),
				applyBatch: jest.fn().mockResolvedValue({ createdAt: [created], images: 0 }),
			})
			const { service, audit } = build(
				settingsWith({ escalation_contacts: { days: 30, action: "delete" } }),
				repository
			)

			await service.runOnce(NOW)

			expect(repository.applyBatch).toHaveBeenCalledWith(
				"escalation_contacts",
				"delete",
				["e1"],
				expect.any(Date),
				NOW
			)
			const entry = audit.writeAudit.mock.calls.find(
				([item]) => (item as { resourceId: string }).resourceId === "escalation_contacts"
			)?.[0]
			expect(entry).toEqual(
				expect.objectContaining({
					after: expect.objectContaining({ action: "delete", removed: 1 }),
				})
			)
		})

		it("audits the screenshots removed with scam submissions", async () => {
			const created = new Date(NOW.getTime() - 60 * DAY)
			const repository = makeRepository({
				listEligible: jest.fn(async (cls: string) =>
					cls === "scam_submissions" ? [{ id: "s1", createdAt: created }] : []
				),
				applyBatch: jest.fn().mockResolvedValue({ createdAt: [created], images: 1 }),
			})
			const { service, audit } = build(
				settingsWith({ scam_submissions: { days: 30, action: "anonymize" } }),
				repository
			)

			await service.runOnce(NOW)

			const entry = audit.writeAudit.mock.calls.find(
				([item]) => (item as { resourceId: string }).resourceId === "scam_submissions"
			)?.[0]
			expect(entry).toEqual(
				expect.objectContaining({
					after: expect.objectContaining({ outcome: "recorded", removed: 1, images: 1 }),
				})
			)
		})

		it("audits a failing class as failed and still runs the others", async () => {
			const repository = makeRepository({
				listEligible: jest.fn(async (cls: string) => {
					if (cls === "conversations") throw new Error("connection reset")
					return []
				}),
			})
			const { service, audit } = build(
				settingsWith({
					conversations: { days: 30, action: "anonymize" },
					scam_submissions: { days: 30, action: "anonymize" },
				}),
				repository
			)

			const result = await service.runOnce(NOW)

			expect(result.classes.find(item => item.class === "conversations")?.outcome).toBe("failed")
			expect(result.classes.find(item => item.class === "scam_submissions")?.outcome).toBe(
				"recorded"
			)
			expect(audit.writeAudit).toHaveBeenCalledTimes(3)
		})
	})

	describe("preview", () => {
		it("reports what the next run would change without writing or auditing", async () => {
			const oldest = new Date(NOW.getTime() - 50 * DAY)
			const repository = makeRepository({
				countEligible: jest.fn(async (_cls, _action, _cutoff, held: boolean) =>
					held
						? { count: 1, from: null, to: null, images: 0 }
						: { count: 4, from: oldest, to: oldest, images: 0 }
				),
				listHeldConversationIds: jest.fn().mockResolvedValue(["held-1"]),
			})
			const { service, audit } = build(
				settingsWith({ conversations: { days: 30, action: "anonymize" } }),
				repository
			)

			const preview = await service.preview(NOW)

			expect(repository.applyBatch).not.toHaveBeenCalled()
			expect(audit.writeAudit).not.toHaveBeenCalled()
			expect(preview.classes.find(item => item.class === "conversations")).toEqual(
				expect.objectContaining({ wouldRemove: 4, held: 1, from: oldest, to: oldest })
			)
			expect(preview.heldConversationIds).toEqual(["held-1"])
		})
	})

	describe("settings", () => {
		it("writes the keys through the settings service with old and new values", async () => {
			const before = settingsWith({ conversations: { days: 30, action: "anonymize" } })
			const after = settingsWith({ conversations: { days: 90, action: "anonymize" } })
			const { service, settingsService } = build(before)

			await expect(service.updateSettings(after, { userId: "dpo-1" })).resolves.toEqual(after)

			expect(settingsService.updateRetentionSettings).toHaveBeenCalledWith(
				keyValuesFromSettings(after),
				before,
				after,
				{ userId: "dpo-1" }
			)
		})

		it("reads the retention keys from the settings service, not from the table", async () => {
			const { service, settingsService } = build(UNSET)
			await service.getSettings()
			expect(settingsService.getRetentionValues).toHaveBeenCalledWith(
				expect.arrayContaining([
					RETENTION_KEYS.conversationsDays,
					RETENTION_KEYS.escalationContactsAction,
				])
			)
		})
	})

	describe("legal hold", () => {
		it("returns NOT_FOUND and audits nothing for an unknown Conversation", async () => {
			const repository = makeRepository({ findLegalHold: jest.fn().mockResolvedValue(null) })
			const { service, audit } = build(UNSET, repository)

			const error = await service
				.setLegalHold("00000000-0000-4000-8000-000000000000", true, { userId: "dpo-1" })
				.catch(caught => caught)
			expect(error).toBeInstanceOf(ORPCError)
			expect((error as { code: string }).code).toBe("NOT_FOUND")
			expect(audit.writeAudit).not.toHaveBeenCalled()
		})

		it("sets the flag and audits the old and new value", async () => {
			const id = "00000000-0000-4000-8000-000000000001"
			const repository = makeRepository({
				findLegalHold: jest.fn().mockResolvedValue({ id, legalHold: false }),
			})
			const { service, audit } = build(UNSET, repository)

			await expect(service.setLegalHold(id, true, { userId: "dpo-1" })).resolves.toEqual({
				id,
				legalHold: true,
			})
			expect(repository.setLegalHold).toHaveBeenCalledWith(id, true, { tx: true })
			expect(audit.writeAudit).toHaveBeenCalledWith(
				expect.objectContaining({
					action: LEGAL_HOLD_UPDATED_ACTION,
					resourceType: "conversations",
					resourceId: id,
					before: { legalHold: false },
					after: { legalHold: true },
				}),
				{ tx: true }
			)
		})
	})
})
