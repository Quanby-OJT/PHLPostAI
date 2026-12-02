import { render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import { SchedulesPanel } from "./schedules-panel"

vi.mock("@/features/reports/api/reports.hooks", () => ({
	useSchedulesQuery: () => ({
		data: [
			{
				id: "schedule-1",
				reportKey: "customer-service-performance",
				cron: "0 16 28-31 * *",
				formats: ["csv"],
				enabled: true,
				lastRunAt: null,
			},
		],
		isError: false,
	}),
	useReportFilesQuery: () => ({
		data: [
			{
				id: "file-1",
				filename: "customer-service-performance-2026-11.csv",
				format: "csv",
				generatedBy: "report-scheduler",
				createdAt: "2026-12-01T00:00:00Z",
			},
		],
	}),
	useCreateScheduleMutation: () => ({ mutate: vi.fn(), isPending: false, error: null }),
	useUpdateScheduleMutation: () => ({ mutate: vi.fn(), isPending: false, error: null }),
	useDeleteScheduleMutation: () => ({ mutate: vi.fn(), isPending: false, error: null }),
	useDownloadReportFileMutation: () => ({ mutate: vi.fn(), isPending: false, error: null }),
}))

describe("SchedulesPanel permissions", () => {
	it("lets schedule managers manage schedules while hiding file downloads without export permission", () => {
		render(
			<SchedulesPanel
				definitions={[
					{
						key: "customer-service-performance",
						title: "Customer-service performance",
						description: "Performance summary",
						filters: [],
						columns: [],
					},
				]}
				canManage
				canDownload={false}
				canView
			/>
		)

		expect(screen.getByRole("button", { name: "Pause" })).toBeInTheDocument()
		expect(screen.getByRole("button", { name: "Delete" })).toBeInTheDocument()
		expect(screen.queryByRole("button", { name: "Download" })).not.toBeInTheDocument()
	})
})
