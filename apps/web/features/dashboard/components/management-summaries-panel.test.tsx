import { fireEvent, render, screen } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { ApiError } from "@/core/lib/api-error"

import { ManagementSummariesPanel } from "./management-summaries-panel"

const mocks = vi.hoisted(() => ({
	useManagementSummariesQuery: vi.fn(),
	useGenerateManagementSummaryMutation: vi.fn(),
	useApproveManagementSummaryMutation: vi.fn(),
	useDiscardManagementSummaryMutation: vi.fn(),
	useExportManagementSummaryMutation: vi.fn(),
	approveMutate: vi.fn(),
	generateMutate: vi.fn(),
	discardMutate: vi.fn(),
	exportMutate: vi.fn(),
}))

vi.mock("@/features/dashboard/api/analytics.hooks", () => ({
	useManagementSummariesQuery: mocks.useManagementSummariesQuery,
	useGenerateManagementSummaryMutation: mocks.useGenerateManagementSummaryMutation,
	useApproveManagementSummaryMutation: mocks.useApproveManagementSummaryMutation,
	useDiscardManagementSummaryMutation: mocks.useDiscardManagementSummaryMutation,
	useExportManagementSummaryMutation: mocks.useExportManagementSummaryMutation,
}))

const summary = {
	id: "00000000-0000-4000-8000-000000000001",
	period: { startDate: "2026-11-01", endDate: "2026-11-30" },
	draft: "Inquiries were 120; compare that with 121.",
	figures: {
		inquiries: 120,
		previousInquiries: 100,
		escalations: 12,
		previousEscalations: 10,
		escalationRate: 0.1,
		previousEscalationRate: 0.1,
		medianResponseTimeMs: 2500,
		previousMedianResponseTimeMs: 3000,
		p95ResponseTimeMs: null,
		previousP95ResponseTimeMs: null,
		byCategory: [{ code: "tracking", count: 60 }],
		previousByCategory: [{ code: "tracking", count: 50 }],
		sentiment: [{ label: "positive", count: 8, share: 0.8 }],
		previousSentiment: [{ label: "positive", count: 6, share: 0.75 }],
		deflection: { version: 2, numerator: 9, denominator: 12, rate: 0.75 },
		previousDeflection: { version: 2, numerator: 6, denominator: 10, rate: 0.6 },
	},
	status: "draft" as const,
	approvedBy: null,
	approvedByName: null,
	createdAt: "2026-12-01T00:00:00.000Z",
	numberReferences: [],
}

describe("ManagementSummariesPanel", () => {
	beforeEach(() => {
		vi.clearAllMocks()
		mocks.useManagementSummariesQuery.mockReturnValue({ data: [summary], isError: false })
		mocks.useGenerateManagementSummaryMutation.mockReturnValue({
			mutate: mocks.generateMutate,
			isPending: false,
			isError: false,
		})
		mocks.useApproveManagementSummaryMutation.mockReturnValue({
			mutate: mocks.approveMutate,
			isPending: false,
		})
		mocks.useDiscardManagementSummaryMutation.mockReturnValue({
			mutate: mocks.discardMutate,
			isPending: false,
		})
		mocks.useExportManagementSummaryMutation.mockReturnValue({
			mutateAsync: mocks.exportMutate,
			isPending: false,
		})
	})

	it("shows each number with its supplied figure and highlights unsupported numbers", () => {
		render(
			<ManagementSummariesPanel
				access={{ roles: [], permissions: ["analytics.summaries.generate"] }}
				period={summary.period}
			/>
		)
		expect(screen.getByText(/inquiries = 120/)).toBeTruthy()
		expect(screen.getByText("121")).toHaveClass("bg-red-200")
	})

	it("lets an approver edit and approve a draft", () => {
		render(
			<ManagementSummariesPanel
				access={{ roles: [], permissions: ["analytics.summaries.approve"] }}
				period={summary.period}
			/>
		)
		fireEvent.change(screen.getByRole("textbox", { name: "Edit management summary" }), {
			target: { value: "Reviewed figure 120." },
		})
		fireEvent.click(screen.getByRole("button", { name: "Approve" }))
		expect(mocks.approveMutate).toHaveBeenCalledWith(
			{ id: summary.id, draft: "Reviewed figure 120." },
			expect.any(Object)
		)
	})

	it("explains that an approved deflection KPI is needed before generating", () => {
		mocks.useGenerateManagementSummaryMutation.mockReturnValue({
			mutate: mocks.generateMutate,
			isPending: false,
			isError: true,
			error: new ApiError(
				404,
				"An approved deflection KPI definition is required. Ask an analytics KPI manager to approve one, then retry."
			),
		})
		render(
			<ManagementSummariesPanel
				access={{ roles: [], permissions: ["analytics.summaries.generate"] }}
				period={summary.period}
			/>
		)
		expect(screen.getByRole("alert")).toHaveTextContent(
			"Ask an analytics KPI manager to approve one"
		)
	})
})
