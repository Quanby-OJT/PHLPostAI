import { ORPCError } from "@orpc/server"

import type { RetentionSettings } from "@repo/contracts"

import { RETENTION_BATCH_SIZE } from "./retention-policy"
import {
	LEGAL_HOLD_UPDATED_ACTION,
	RETENTION_RUN_COMPLETED_ACTION,
	RETENTION_SETTINGS_UPDATED_ACTION,
	RetentionService,
} from "./retention.service"

// The package root also loads the ESM-only oRPC contracts, which Jest cannot require.
// The retention schema file is pure Zod, so load it directly.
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

function makeRepository(overrides: Record<string, jest.Mock> = {}) {
	return {
		readSettingsForJob: jest.fn().mockResolvedValue(undefined),
		readSettingsValue: jest.fn().mockResolvedValue(undefined),
		writeSettings: jest.fn().mockResolvedValue(undefined),
		transaction: jest.fn(async (fn: (tx: unknown) => unknown) => fn({ tx: true })),
		findLegalHold: jest.fn(),
		setLegalHold: jest.fn().mockResolvedValue(undefined),
		countEligible: jest.fn().mockResolvedValue({ count: 0, from: null, to: null }),
		listEligible: jest.fn().mockResolvedValue([]),
		listHeldConversationIds: jest.fn().mockResolvedValue([]),
		applyBatch: jest.fn().mockResolvedValue({ createdAt: [], images: 0 }),
		...overrides,
	}
}

function makeAudit() {
	return { writeAudit: jest.fn().mockResolvedValue(undefined) }
}

function build(repository: ReturnType<typeof makeRepository>, audit = makeAudit()) {
	const service = new RetentionService(repository as never, audit as never)
	return { service, audit }
}

describe("RetentionService", () => {
	describe("runOnce", () => {
		it("removes nothing and audits every class as skipped when no period is set", async () => {
			const repository = makeRepository()
			const { service, audit } = build(repository)

			const result = await service.runOnce(NOW)

			expect(repository.applyBatch).not.toHaveBeenCalled()
			expect(result.classes.map(item => item.outcome)).toEqual(["skipped", "skipped", "skipped"])
			expect(audit.writeAudit).toHaveBeenCalledTimes(3)
			const classesAudited = audit.writeAudit.mock.calls.map(
				([entry]) => (entry as { resourceId: string }).resourceId
			)
			expect(classesAudited).toEqual(["conversations", "scam_submissions", "escalation_contacts"])
			for (const [entry] of audit.writeAudit.mock.calls) {
				expect(entry).toEqual(
					expect.objectContaining({
						actorType: "system",
						action: RETENTION_RUN_COMPLETED_ACTION,
						after: expect.objectContaining({ outcome: "skipped", removed: 0 }),
					})
				)
			}
		})

		it("anonymizes past-period conversations and audits the range and counts", async () => {
			const oldest = new Date(NOW.getTime() - 40 * DAY)
			const newest = new Date(NOW.getTime() - 31 * DAY)
			const repository = makeRepository({
				readSettingsForJob: jest
					.fn()
					.mockResolvedValue(settingsWith({ conversations: { days: 30, action: "anonymize" } })),
				countEligible: jest.fn(async (_cls, _action, _cutoff, held: boolean) =>
					held ? { count: 1, from: null, to: null } : { count: 2, from: oldest, to: newest }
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
			const { service, audit } = build(repository)

			await service.runOnce(NOW)

			const cutoff = new Date(NOW.getTime() - 30 * DAY)
			expect(repository.applyBatch).toHaveBeenCalledWith(
				"conversations",
				"anonymize",
				["c1", "c2"],
				cutoff,
				NOW
			)
			const conversationsEntry = audit.writeAudit.mock.calls[0][0]
			expect(conversationsEntry).toEqual(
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
				readSettingsForJob: jest
					.fn()
					.mockResolvedValue(settingsWith({ conversations: { days: 30, action: "anonymize" } })),
				listEligible: jest.fn().mockResolvedValueOnce(full).mockResolvedValue([]),
				applyBatch: jest
					.fn()
					.mockResolvedValue({ createdAt: full.map(item => item.createdAt), images: 0 }),
			})
			const { service, audit } = build(repository)

			await service.runOnce(NOW)

			expect(repository.applyBatch).toHaveBeenCalledTimes(1)
			expect(audit.writeAudit.mock.calls[0][0].after).toEqual(
				expect.objectContaining({ removed: RETENTION_BATCH_SIZE, batches: 1, partial: false })
			)
		})

		it("audits the screenshots removed with scam submissions", async () => {
			const created = new Date(NOW.getTime() - 60 * DAY)
			const repository = makeRepository({
				readSettingsForJob: jest
					.fn()
					.mockResolvedValue(settingsWith({ scam_submissions: { days: 30, action: "anonymize" } })),
				listEligible: jest
					.fn()
					.mockImplementation(async (cls: string) =>
						cls === "scam_submissions" ? [{ id: "s1", createdAt: created }] : []
					),
				applyBatch: jest.fn().mockResolvedValue({ createdAt: [created], images: 1 }),
			})
			const { service, audit } = build(repository)

			await service.runOnce(NOW)

			const scamEntry = audit.writeAudit.mock.calls.find(
				([entry]) => (entry as { resourceId: string }).resourceId === "scam_submissions"
			)?.[0]
			expect(scamEntry).toEqual(
				expect.objectContaining({
					after: expect.objectContaining({ outcome: "recorded", removed: 1, images: 1 }),
				})
			)
		})

		it("audits a failing class as failed and still runs the others", async () => {
			const repository = makeRepository({
				readSettingsForJob: jest.fn().mockResolvedValue(
					settingsWith({
						conversations: { days: 30, action: "anonymize" },
						scam_submissions: { days: 30, action: "delete" },
					})
				),
				listEligible: jest.fn(async (cls: string) => {
					if (cls === "conversations") throw new Error("connection reset")
					return []
				}),
			})
			const { service, audit } = build(repository)

			const result = await service.runOnce(NOW)

			expect(result.classes.find(item => item.class === "conversations")?.outcome).toBe("failed")
			expect(result.classes.find(item => item.class === "scam_submissions")?.outcome).toBe(
				"recorded"
			)
			expect(audit.writeAudit).toHaveBeenCalledTimes(3)
			expect(audit.writeAudit.mock.calls[0][0].after).toEqual(
				expect.objectContaining({ outcome: "failed" })
			)
		})
	})

	describe("preview", () => {
		it("reports what the next run would remove without writing or auditing", async () => {
			const oldest = new Date(NOW.getTime() - 50 * DAY)
			const repository = makeRepository({
				readSettingsForJob: jest
					.fn()
					.mockResolvedValue(settingsWith({ conversations: { days: 30, action: "anonymize" } })),
				countEligible: jest.fn(async (_cls, _action, _cutoff, held: boolean) =>
					held ? { count: 1, from: null, to: null } : { count: 4, from: oldest, to: oldest }
				),
				listHeldConversationIds: jest.fn().mockResolvedValue(["held-1"]),
			})
			const { service, audit } = build(repository)

			const preview = await service.preview(NOW)

			expect(repository.applyBatch).not.toHaveBeenCalled()
			expect(audit.writeAudit).not.toHaveBeenCalled()
			const conversations = preview.classes.find(item => item.class === "conversations")
			expect(conversations).toEqual(
				expect.objectContaining({ wouldRemove: 4, held: 1, from: oldest, to: oldest })
			)
			expect(preview.heldConversationIds).toEqual(["held-1"])
			expect(preview.heldConversationIdsTruncated).toBe(false)
		})
	})

	describe("settings", () => {
		it("writes the new periods and the old and new values in one transaction", async () => {
			const before = settingsWith({ conversations: { days: 30, action: "anonymize" } })
			const after = settingsWith({ conversations: { days: 90, action: "anonymize" } })
			const repository = makeRepository({
				readSettingsValue: jest.fn().mockResolvedValue(before),
			})
			const { service, audit } = build(repository)

			await expect(service.updateSettings(after, { userId: "admin-1" })).resolves.toEqual(after)

			expect(repository.transaction).toHaveBeenCalledTimes(1)
			expect(repository.writeSettings).toHaveBeenCalledWith(after, "admin-1", { tx: true })
			expect(audit.writeAudit).toHaveBeenCalledWith(
				expect.objectContaining({
					actorId: "admin-1",
					action: RETENTION_SETTINGS_UPDATED_ACTION,
					resourceType: "assistant_settings",
					before,
					after,
				}),
				{ tx: true }
			)
		})
	})

	describe("legal hold", () => {
		it("returns NOT_FOUND and audits nothing for an unknown Conversation", async () => {
			const repository = makeRepository({ findLegalHold: jest.fn().mockResolvedValue(null) })
			const { service, audit } = build(repository)

			await expect(
				service.setLegalHold("00000000-0000-4000-8000-000000000000", true, { userId: "dpo-1" })
			).rejects.toBeInstanceOf(ORPCError)
			expect(audit.writeAudit).not.toHaveBeenCalled()
		})

		it("sets the flag and audits the old and new value", async () => {
			const id = "00000000-0000-4000-8000-000000000001"
			const repository = makeRepository({
				findLegalHold: jest.fn().mockResolvedValue({ id, legalHold: false }),
			})
			const { service, audit } = build(repository)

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
