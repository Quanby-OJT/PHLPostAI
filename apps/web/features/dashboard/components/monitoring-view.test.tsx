import { render, screen } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { MonitoringView } from "./monitoring-view"

const mocks = vi.hoisted(() => ({
	useMonitoringReportQuery: vi.fn(),
	useMarkInaccurateMutation: vi.fn(),
	useSaveMonitoringSettingsMutation: vi.fn(),
}))

vi.mock("@/features/dashboard/api/monitoring.hooks", () => ({
	useMonitoringReportQuery: mocks.useMonitoringReportQuery,
	useMarkInaccurateMutation: mocks.useMarkInaccurateMutation,
	useSaveMonitoringSettingsMutation: mocks.useSaveMonitoringSettingsMutation,
}))

describe("MonitoringView (ANL-8)", () => {
	beforeEach(() => {
		mocks.useMonitoringReportQuery.mockReturnValue({
			isLoading: false,
			isError: false,
			data: {
				from: "2026-12-01",
				to: "2026-12-01",
				groupBy: null,
				answers: {
					total: 2,
					confidentRate: 0.5,
					uncertainRate: 0.5,
					blockedRate: 0,
					failedRate: 0,
					medianLatencyMs: 120,
					p95LatencyMs: 240,
					retrievalHitRate: 0.5,
					inaccurateCount: 1,
				},
				breakdown: [],
				providers: [
					{
						provider: "openai",
						available: "up",
						failovers: 1,
						requests: 8,
						tokens: 800,
						requestAllowance: 10,
						tokenAllowance: 1000,
						requestUsageRate: 0.8,
						tokenUsageRate: 1,
						requestUsageFlag: "warning",
						tokenUsageFlag: "limit",
					},
				],
				limits: {},
				needsAttention: [
					{
						metric: "Confident answer rate",
						actual: 0.5,
						limit: 0.7,
						comparison: "min",
						conversationIds: ["00000000-0000-4000-8000-000000000001"],
					},
				],
				inaccurateCandidates: [],
				answersForReview: [],
				traceViewerUrl: null,
				traces: [],
			},
		})
		mocks.useMarkInaccurateMutation.mockReturnValue({ mutateAsync: vi.fn(), isPending: false })
		mocks.useSaveMonitoringSettingsMutation.mockReturnValue({
			mutateAsync: vi.fn(),
			isPending: false,
		})
	})

	it("shows rate and allowance flags, and hides transcript links when the user lacks transcript access", () => {
		render(
			<MonitoringView canConfigure={false} canViewTranscripts={false} canCurateEvaluation={false} />
		)

		expect(screen.getAllByText("50.0%")).toHaveLength(3)
		expect(screen.getByText("80% requests, 100% tokens")).toBeInTheDocument()
		expect(screen.getByText("Needs attention")).toBeInTheDocument()
		expect(screen.queryByRole("link", { name: /00000000/ })).not.toBeInTheDocument()
		expect(screen.queryByText("Monitoring limits and monthly allowances")).not.toBeInTheDocument()
	})
})
