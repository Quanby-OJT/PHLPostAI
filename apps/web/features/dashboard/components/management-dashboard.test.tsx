import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { ManagementDashboard } from "./management-dashboard"

const mocks = vi.hoisted(() => ({
	useAnalyticsDashboardQuery: vi.fn(),
	useDashboardLayoutQuery: vi.fn(),
	useSaveDashboardLayoutMutation: vi.fn(),
	useManagementSummariesQuery: vi.fn(() => ({ data: [], isError: false })),
	useGenerateManagementSummaryMutation: vi.fn(() => ({ mutate: vi.fn(), isPending: false })),
	useApproveManagementSummaryMutation: vi.fn(() => ({ mutate: vi.fn(), isPending: false })),
	useDiscardManagementSummaryMutation: vi.fn(() => ({ mutate: vi.fn() })),
	useExportManagementSummaryMutation: vi.fn(() => ({ mutateAsync: vi.fn() })),
}))

vi.mock("@/features/dashboard/api/analytics.hooks", () => ({
	useAnalyticsDashboardQuery: mocks.useAnalyticsDashboardQuery,
	useDashboardLayoutQuery: mocks.useDashboardLayoutQuery,
	useSaveDashboardLayoutMutation: mocks.useSaveDashboardLayoutMutation,
	useManagementSummariesQuery: mocks.useManagementSummariesQuery,
	useGenerateManagementSummaryMutation: mocks.useGenerateManagementSummaryMutation,
	useApproveManagementSummaryMutation: mocks.useApproveManagementSummaryMutation,
	useDiscardManagementSummaryMutation: mocks.useDiscardManagementSummaryMutation,
	useExportManagementSummaryMutation: mocks.useExportManagementSummaryMutation,
}))

describe("ManagementDashboard tile customization", () => {
	beforeEach(() => {
		mocks.useAnalyticsDashboardQuery.mockReset()
		mocks.useDashboardLayoutQuery.mockReset()
		mocks.useSaveDashboardLayoutMutation.mockReset()
		mocks.useAnalyticsDashboardQuery.mockReturnValue({
			data: {
				availableFilters: { categories: [], languages: [], channels: [] },
				daily: [],
				byCategory: [],
				byLanguage: [],
				byChannel: [],
				inquiries: 0,
				escalations: 0,
				escalationRate: null,
				medianResponseTimeMs: null,
				p95ResponseTimeMs: null,
				customerInsights: {
					sentiment: [],
					helpfulRatingShare: null,
					concernsAvailable: true,
					concernsSampled: true,
					topConcerns: [
						{
							topic: "tracking concern 1 (en)",
							category: "tracking",
							language: "en",
							count: 4,
							change: 1,
						},
					],
					risingCategories: [
						{
							category: "rates",
							count: 8,
							previousCount: 4,
							changePercent: 100,
							startDate: "2026-11-30",
						},
					],
				},
			},
			isLoading: false,
			isFetching: false,
			isError: false,
		})
		mocks.useDashboardLayoutQuery.mockReturnValue({
			data: {
				tiles: [
					"inquiry-volume",
					"by-category",
					"by-language",
					"by-channel",
					"escalations",
					"response-time",
					"sentiment",
					"customer-concerns",
					"category-trends",
				],
			},
			isError: false,
		})
		mocks.useSaveDashboardLayoutMutation.mockReturnValue({
			mutate: vi.fn(),
			isPending: false,
			isSuccess: false,
			isError: false,
		})
	})

	it("keeps the customization controls in the same order as the dashboard tiles", async () => {
		render(
			<ManagementDashboard access={{ roles: [], permissions: ["analytics.dashboard.view"] }} />
		)

		const customize = screen.getByText("Customize dashboard tiles").closest("details")
		expect(customize).not.toBeNull()
		const controls = within(customize as HTMLElement)
		fireEvent.click(controls.getByRole("button", { name: "Move Inquiry volume over time down" }))

		await waitFor(() => {
			const labels = controls
				.getAllByRole("checkbox")
				.map(checkbox => checkbox.parentElement?.textContent?.trim())
			expect(labels.indexOf("Inquiries by category")).toBeLessThan(
				labels.indexOf("Inquiry volume over time")
			)
		})
	})

	it("renders the three ANL-4 insights as separate dashboard tiles", () => {
		render(
			<ManagementDashboard access={{ roles: [], permissions: ["analytics.dashboard.view"] }} />
		)

		expect(screen.getAllByText("Sentiment and helpful ratings")).toHaveLength(2)
		expect(screen.getAllByText("Recurring customer concerns")).toHaveLength(2)
		expect(screen.getAllByText("Rising inquiry categories")).toHaveLength(2)
		expect(screen.getAllByText("tracking concern 1 (en)").length).toBeGreaterThan(0)
		expect(screen.getAllByText("rates since 2026-11-30").length).toBeGreaterThan(0)
		expect(
			screen.getAllByText("Concern counts use up to 200 recent questions per period.").length
		).toBeGreaterThan(0)
	})

	it("shows an unavailable message when concern embedding fails", () => {
		mocks.useAnalyticsDashboardQuery.mockReturnValue({
			data: {
				availableFilters: { categories: [], languages: [], channels: [] },
				daily: [],
				byCategory: [],
				byLanguage: [],
				byChannel: [],
				inquiries: 0,
				escalations: 0,
				escalationRate: null,
				medianResponseTimeMs: null,
				p95ResponseTimeMs: null,
				customerInsights: {
					sentiment: [],
					helpfulRatingShare: null,
					concernsAvailable: false,
					concernsSampled: false,
					topConcerns: [],
					risingCategories: [],
				},
			},
			isLoading: false,
			isFetching: false,
			isError: false,
		})
		render(
			<ManagementDashboard access={{ roles: [], permissions: ["analytics.dashboard.view"] }} />
		)
		expect(
			screen.getAllByText("Customer concerns are temporarily unavailable.").length
		).toBeGreaterThan(0)
	})
})
