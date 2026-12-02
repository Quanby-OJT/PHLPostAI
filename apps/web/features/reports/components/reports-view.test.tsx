import { render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import { ReportsView } from "./reports-view"

vi.mock("@/features/reports/api/reports.hooks", () => ({
	useReportsListQuery: () => ({
		data: [
			{
				key: "customer-service-performance",
				title: "Customer-service performance",
				description: "Performance summary",
				filters: [],
				columns: [{ key: "value", label: "Value" }],
			},
		],
		isPending: false,
		error: null,
	}),
	useRunReportQuery: () => ({
		data: {
			rows: [],
			columns: [{ key: "value", label: "Value" }],
			total: 0,
			page: 1,
			pageSize: 25,
		},
		isFetching: false,
		error: null,
	}),
	useExportReportMutation: () => ({ mutate: vi.fn(), isPending: false, error: null }),
}))

vi.mock("@/features/reports/components/schedules-panel", () => ({
	SchedulesPanel: ({ canManage }: { canManage: boolean }) =>
		canManage ? <div>Schedule management</div> : null,
}))

describe("ReportsView export permissions", () => {
	it("lets view-only users read the report without export controls", () => {
		render(<ReportsView canView canExport={false} canManageSchedules={false} />)

		expect(screen.getAllByText("Customer-service performance").length).toBeGreaterThan(0)
		expect(screen.getByRole("button", { name: "Apply filters" })).toBeInTheDocument()
		for (const format of ["CSV", "JSON", "XLSX", "PDF"]) {
			expect(screen.queryByRole("button", { name: `Export ${format}` })).not.toBeInTheDocument()
		}
	})

	it("offers all permitted export controls to users with export permission", () => {
		render(<ReportsView canView canExport canManageSchedules={false} />)

		for (const format of ["CSV", "JSON", "XLSX", "PDF"]) {
			expect(screen.getByRole("button", { name: `Export ${format}` })).toBeInTheDocument()
		}
	})

	it("lets an export-only user select, run, and export a report", () => {
		render(<ReportsView canView={false} canExport canManageSchedules={false} />)

		expect(screen.getAllByText("Customer-service performance").length).toBeGreaterThan(0)
		expect(screen.getByRole("button", { name: "Apply filters" })).toBeInTheDocument()
		expect(screen.getByRole("button", { name: "Export CSV" })).toBeInTheDocument()
	})

	it("lets schedule managers configure schedules without report-view permission", () => {
		render(<ReportsView canView={false} canExport={false} canManageSchedules />)

		expect(screen.getByText("Schedule management")).toBeInTheDocument()
		expect(screen.queryByRole("button", { name: "Apply filters" })).not.toBeInTheDocument()
	})
})
