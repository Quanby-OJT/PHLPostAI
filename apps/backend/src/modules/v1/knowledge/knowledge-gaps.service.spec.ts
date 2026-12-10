import type { RagGatewayService } from "@/modules/v1/corpus/rag-gateway.service"

import type { KnowledgeGapsRepository } from "./knowledge-gaps.repository"
import { draftBody, KnowledgeGapsService } from "./knowledge-gaps.service"
import type { KnowledgeActor, KnowledgeService } from "./knowledge.service"

jest.mock("@orpc/server", () => ({
	ORPCError: class ORPCError extends Error {
		constructor(
			public readonly code: string,
			options?: { message?: string }
		) {
			super(options?.message ?? code)
		}
	},
}))
jest.mock("@/config/env.config", () => ({ env: { NODE_ENV: "test" } }))
jest.mock("@/common/database/database.client", () => ({ db: {} }))
jest.mock("./knowledge-gaps.repository", () => ({
	KnowledgeGapsRepository: class KnowledgeGapsRepository {},
}))
jest.mock("./knowledge.service", () => ({ KnowledgeService: class KnowledgeService {} }))
jest.mock("@/modules/v1/corpus/rag-gateway.service", () => ({
	RagGatewayService: class RagGatewayService {},
}))
jest.mock("@/common/audit/audit.service", () => ({ AuditService: class AuditService {} }))

const ACTOR: KnowledgeActor = {
	userId: "km-1",
	permissions: ["knowledge.gaps.view"],
	requestId: "r1",
}
const GAP_ID = "22222222-2222-4222-8222-222222222222"
const ARTICLE_ID = "33333333-3333-4333-8333-333333333333"

/** Renewal questions point one way, office questions another. */
function vectorFor(text: string): number[] {
	return /renew/i.test(text) ? [1, 0.05] : [0.05, 1]
}

function gapRow(overrides: Record<string, unknown> = {}) {
	return {
		id: GAP_ID,
		label: "How do I renew my Postal ID?",
		category: "postal-id",
		language: "en",
		questionCount: 3,
		examplesMasked: ["How do I renew my Postal ID?"],
		status: "open",
		draftArticleId: null,
		createdAt: new Date("2026-11-20T00:00:00Z"),
		updatedAt: new Date("2026-11-20T00:00:00Z"),
		...overrides,
	}
}

function question(text: string, askedAt = new Date("2026-11-25T00:00:00Z")) {
	return { text, category: "postal-id", language: "en", askedAt }
}

type RepositoryMethod =
	| "list"
	| "find"
	| "listByStatus"
	| "unansweredQuestions"
	| "confidentQuestions"
	| "firstApprovals"
	| "claimForDraft"
	| "releaseDraftClaim"
	| "linkDraft"
	| "applyRebuild"

let repository: Record<RepositoryMethod, jest.Mock>
let knowledge: { create: jest.Mock }
let gateway: { embedGapQuestions: jest.Mock }
let audit: { writeAudit: jest.Mock }

function service() {
	return new KnowledgeGapsService(
		repository as unknown as KnowledgeGapsRepository,
		knowledge as unknown as KnowledgeService,
		gateway as unknown as RagGatewayService,
		audit as never
	)
}

function applied() {
	return repository.applyRebuild.mock.calls[0]?.[0]
}

beforeEach(() => {
	repository = {
		list: jest.fn().mockResolvedValue([]),
		find: jest.fn().mockResolvedValue(gapRow()),
		listByStatus: jest.fn().mockResolvedValue([]),
		unansweredQuestions: jest.fn().mockResolvedValue([]),
		confidentQuestions: jest.fn().mockResolvedValue([]),
		firstApprovals: jest.fn().mockResolvedValue(new Map()),
		claimForDraft: jest.fn().mockResolvedValue(gapRow({ status: "in_progress" })),
		releaseDraftClaim: jest.fn().mockResolvedValue(undefined),
		linkDraft: jest
			.fn()
			.mockResolvedValue(gapRow({ status: "in_progress", draftArticleId: ARTICLE_ID })),
		applyRebuild: jest.fn().mockResolvedValue(true),
	}
	knowledge = { create: jest.fn().mockResolvedValue({ id: ARTICLE_ID }) }
	gateway = {
		embedGapQuestions: jest.fn(async ({ texts }: { texts: string[] }) => ({
			embeddingModel: "test",
			embeddings: texts.map(vectorFor),
		})),
	}
	audit = { writeAudit: jest.fn().mockResolvedValue(undefined) }
})

describe("KnowledgeGapsService (KB-3)", () => {
	describe("AC1: grouping unanswered questions", () => {
		it("groups similar questions with a count, category, language and masked examples", async () => {
			repository.unansweredQuestions.mockResolvedValue([
				question("How do I renew my Postal ID?"),
				question("Postal ID renewal for [ID_NUMBER]?"),
				question("Where is the Cebu post office?"),
			])

			const result = await service().rebuild(ACTOR)

			expect(result).toEqual({ groups: 2, questions: 3, resolved: 0 })
			expect(applied().open).toEqual([
				expect.objectContaining({
					category: "postal-id",
					language: "en",
					questionCount: 2,
					examplesMasked: ["How do I renew my Postal ID?", "Postal ID renewal for [ID_NUMBER]?"],
				}),
				expect.objectContaining({ questionCount: 1 }),
			])
		})

		it("embeds only the stored masked text, in batches of at most 200", async () => {
			repository.unansweredQuestions.mockResolvedValue(
				Array.from({ length: 250 }, (_, index) => question(`Office question ${index}`))
			)

			await service().rebuild(ACTOR)

			expect(gateway.embedGapQuestions).toHaveBeenCalledTimes(2)
			expect(gateway.embedGapQuestions.mock.calls[0]?.[0].texts).toHaveLength(200)
			expect(gateway.embedGapQuestions.mock.calls[1]?.[0].texts).toHaveLength(50)
		})

		it("folds new questions into a group already in progress instead of opening a duplicate", async () => {
			repository.listByStatus.mockResolvedValue([
				gapRow({ status: "in_progress", draftArticleId: ARTICLE_ID }),
			])
			repository.unansweredQuestions.mockResolvedValue([
				question("How do I renew my Postal ID?"),
				question("Renew Postal ID online?"),
			])

			await service().rebuild()

			expect(applied().open).toEqual([])
			expect(applied().updates).toEqual([expect.objectContaining({ id: GAP_ID, questionCount: 2 })])
		})

		it("leaves a resolved group alone", async () => {
			repository.listByStatus.mockResolvedValue([gapRow({ status: "resolved" })])
			repository.unansweredQuestions.mockResolvedValue([question("How do I renew?")])

			await service().rebuild()

			expect(applied()).toEqual({ open: [], updates: [], resolvedIds: [] })
		})

		it("opens a new group when it only loosely matches a resolved one", async () => {
			gateway.embedGapQuestions.mockImplementation(async ({ texts }: { texts: string[] }) => ({
				embeddingModel: "test",
				embeddings: texts.map(text => (/box/i.test(text) ? [0.7, 0.714] : [1, 0])),
			}))
			repository.listByStatus.mockResolvedValue([
				gapRow({
					status: "resolved",
					examplesMasked: ["What are the requirements for a Postal ID?"],
				}),
			])
			repository.unansweredQuestions.mockResolvedValue([
				question("How do I rent a post office box?"),
				question("Requirements for a post office box?"),
			])

			await service().rebuild()

			expect(applied().open).toEqual([expect.objectContaining({ questionCount: 2 })])
		})

		it("audits a rebuild a person started, but not the hourly job", async () => {
			await service().rebuild(ACTOR)
			expect(audit.writeAudit).toHaveBeenCalledWith(
				expect.objectContaining({ action: "knowledge.gaps.rebuilt", actorId: "km-1" })
			)

			audit.writeAudit.mockClear()
			repository.applyRebuild.mockClear()
			await service().rebuild()
			expect(audit.writeAudit).not.toHaveBeenCalled()
		})

		it("reports nothing written when another rebuild holds the lock", async () => {
			repository.applyRebuild.mockResolvedValue(false)
			repository.unansweredQuestions.mockResolvedValue([question("How do I renew?")])

			expect(await service().rebuild(ACTOR)).toEqual({ groups: 0, questions: 0, resolved: 0 })
			expect(audit.writeAudit).not.toHaveBeenCalled()
		})

		it("fails when the embedding service answers badly", async () => {
			repository.unansweredQuestions.mockResolvedValue([question("How do I renew?")])
			gateway.embedGapQuestions.mockResolvedValue({ embeddings: [] })

			await expect(service().rebuild(ACTOR)).rejects.toThrow(/unexpected response/)
			expect(repository.applyRebuild).not.toHaveBeenCalled()
		})
	})

	describe("AC3: resolving a group", () => {
		const approvedAt = new Date("2026-11-26T00:00:00Z")

		beforeEach(() => {
			repository.listByStatus.mockResolvedValue([
				gapRow({ status: "in_progress", draftArticleId: ARTICLE_ID }),
			])
			repository.firstApprovals.mockResolvedValue(new Map([[ARTICLE_ID, approvedAt]]))
		})

		it("resolves it once a similar question is answered confidently after approval", async () => {
			repository.confidentQuestions.mockResolvedValue([
				question("How can I renew my Postal ID?", new Date("2026-11-27T00:00:00Z")),
			])

			const result = await service().rebuild()

			expect(repository.confidentQuestions).toHaveBeenCalledWith(approvedAt, 200)
			expect(applied().resolvedIds).toEqual([GAP_ID])
			expect(result.resolved).toBe(1)
		})

		it("stays in progress when only a different question was answered", async () => {
			repository.confidentQuestions.mockResolvedValue([
				question("Where is the Cebu post office?", new Date("2026-11-27T00:00:00Z")),
			])

			await service().rebuild()

			expect(applied().resolvedIds).toEqual([])
		})

		it("stays in progress while the draft is not approved", async () => {
			repository.firstApprovals.mockResolvedValue(new Map())

			await service().rebuild()

			expect(repository.confidentQuestions).not.toHaveBeenCalled()
			expect(applied().resolvedIds).toEqual([])
		})
	})

	describe("AC2: draft article", () => {
		it("creates a draft pre-filled with the examples and marks the group in progress", async () => {
			const result = await service().draft(GAP_ID, ACTOR)

			expect(repository.claimForDraft).toHaveBeenCalledWith(GAP_ID)
			expect(knowledge.create).toHaveBeenCalledWith(
				{
					title: "How do I renew my Postal ID?",
					category: "postal-id",
					languages: ["en"],
					language: "en",
					body: draftBody(["How do I renew my Postal ID?"]),
				},
				ACTOR
			)
			expect(repository.linkDraft).toHaveBeenCalledWith(GAP_ID, ARTICLE_ID)
			expect(result).toEqual({
				gap: expect.objectContaining({ status: "in_progress", draftArticleId: ARTICLE_ID }),
				articleId: ARTICLE_ID,
			})
			expect(audit.writeAudit).toHaveBeenCalledWith(
				expect.objectContaining({
					action: "knowledge.gap.draft_created",
					resourceType: "knowledge_gap",
					resourceId: GAP_ID,
				})
			)
		})

		it("puts the example questions in the draft body", () => {
			expect(draftBody(["How do I renew?", "Renewal fee?"])).toContain(
				"- How do I renew?\n- Renewal fee?"
			)
		})

		it("drafts in English when the group's language has no articles", async () => {
			repository.claimForDraft.mockResolvedValue(
				gapRow({ status: "in_progress", language: "unsupported" })
			)

			await service().draft(GAP_ID, ACTOR)

			expect(knowledge.create).toHaveBeenCalledWith(
				expect.objectContaining({ language: "en", languages: ["en"] }),
				ACTOR
			)
		})

		it("refuses a group that already has a draft", async () => {
			repository.claimForDraft.mockResolvedValue(null)

			await expect(service().draft(GAP_ID, ACTOR)).rejects.toThrow(/already been started/)
			expect(knowledge.create).not.toHaveBeenCalled()
		})

		it("answers not found for a group that was regrouped away", async () => {
			repository.find.mockResolvedValue(null)

			await expect(service().draft(GAP_ID, ACTOR)).rejects.toThrow(/no longer exists/)
		})

		it("reopens the group when the draft cannot be created", async () => {
			knowledge.create.mockRejectedValue(new Error("database down"))

			await expect(service().draft(GAP_ID, ACTOR)).rejects.toThrow("database down")
			expect(repository.releaseDraftClaim).toHaveBeenCalledWith(GAP_ID)
			expect(repository.linkDraft).not.toHaveBeenCalled()
		})
	})
})
