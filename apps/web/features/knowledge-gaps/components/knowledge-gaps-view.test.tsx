import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, describe, expect, it, vi } from "vitest"

import type { KnowledgeGapUi } from "@/features/knowledge-gaps/api/knowledge-gaps.hooks"

import { KnowledgeGapsView } from "./knowledge-gaps-view"

const draftMutate = vi.fn()
const rebuildMutate = vi.fn()
let gaps: KnowledgeGapUi[]

vi.mock("@/features/knowledge-gaps/api/knowledge-gaps.hooks", () => ({
	useKnowledgeGapsQuery: () => ({ data: gaps, isPending: false, isError: false }),
	useRebuildKnowledgeGapsMutation: () => ({ mutateAsync: rebuildMutate, isPending: false }),
	useDraftFromGapMutation: () => ({ mutateAsync: draftMutate, isPending: false }),
}))

function gap(overrides: Partial<KnowledgeGapUi> = {}): KnowledgeGapUi {
	return {
		id: "22222222-2222-4222-8222-222222222222",
		label: "How do I renew my Postal ID?",
		category: "postal-id",
		language: "fil",
		questionCount: 4,
		examplesMasked: ["How do I renew my Postal ID?", "Renew Postal ID for [ID_NUMBER]?"],
		status: "open",
		draftArticleId: null,
		updatedAt: "2026-12-02T00:00:00Z",
		...overrides,
	}
}

describe("KnowledgeGapsView (KB-3)", () => {
	beforeEach(() => {
		draftMutate.mockReset().mockResolvedValue({})
		rebuildMutate.mockReset().mockResolvedValue({ groups: 2, questions: 5, resolved: 0 })
		gaps = [gap()]
	})

	it("AC1: shows each group's count, category, language and masked examples", () => {
		render(<KnowledgeGapsView canDraft />)

		expect(
			screen.getByText("How do I renew my Postal ID?", { selector: "span" })
		).toBeInTheDocument()
		expect(screen.getByText(/4 questions/)).toBeInTheDocument()
		expect(screen.getByText("postal-id")).toBeInTheDocument()
		expect(screen.getByText(/Filipino/)).toBeInTheDocument()
		expect(screen.getByText("Renew Postal ID for [ID_NUMBER]?")).toBeInTheDocument()
	})

	it("AC2: starts a draft from an open group", async () => {
		const user = userEvent.setup()
		render(<KnowledgeGapsView canDraft />)

		await user.click(screen.getByRole("button", { name: "Draft article" }))

		expect(draftMutate).toHaveBeenCalledWith(gap().id)
	})

	it("hides Draft article without knowledge.articles.manage", () => {
		render(<KnowledgeGapsView canDraft={false} />)

		expect(screen.queryByRole("button", { name: "Draft article" })).not.toBeInTheDocument()
	})

	it("links a group in progress to its draft", () => {
		gaps = [gap({ status: "in_progress", draftArticleId: "33333333-3333-4333-8333-333333333333" })]
		render(<KnowledgeGapsView canDraft />)

		expect(screen.getByText("In progress")).toBeInTheDocument()
		expect(screen.queryByRole("button", { name: "Draft article" })).not.toBeInTheDocument()
		expect(screen.getByRole("link", { name: "Open the draft in Knowledge base" })).toHaveAttribute(
			"href",
			"/knowledge"
		)
	})

	it("regroups on demand and reports the result", async () => {
		const user = userEvent.setup()
		render(<KnowledgeGapsView canDraft />)

		await user.click(screen.getByRole("button", { name: "Regroup now" }))

		expect(await screen.findByRole("status")).toHaveTextContent(
			"Grouped 5 unanswered questions into 2 open groups."
		)
	})
})
