import { fireEvent, render, screen, within } from "@testing-library/react"
import { expect, it, vi } from "vitest"

import { getAccessibleNavItems } from "../lib/nav-items"
import { ScamTrendsView } from "./scam-trends-view"

const mockQuery = vi.hoisted(() => vi.fn())
vi.mock("@/features/dashboard/api/analytics.hooks", () => ({ useScamTrendsQuery: mockQuery }))

it("renders all breakdowns and pattern dates, keeps domains inert, and applies dates", () => {
	mockQuery.mockReturnValue({
		data: {
			daily: [{ date: "2026-12-01", count: 4 }],
			byRisk: [{ code: "high", count: 4 }],
			byIndicator: [{ code: "lookalike_domain", count: 3 }],
			byFinding: [{ code: "confirmed_scam", count: 2 }],
			patterns: [
				{
					id: "pattern",
					title: "Confirmed scam",
					firstSeen: "2026-11-30T03:00:00Z",
					lastSeen: "2026-12-01T04:00:00Z",
					matchCount: 3,
				},
			],
			domains: [{ domain: "parcel-alert.com", count: 2 }],
		},
		isPending: false,
		isError: false,
	})
	render(<ScamTrendsView />)
	expect(screen.getByRole("img", { name: "Daily submissions" })).toBeInTheDocument()
	for (const name of ["By risk level", "By indicator", "By review finding"]) {
		expect(screen.getByRole("list", { name })).toBeInTheDocument()
	}
	const patterns = within(screen.getByRole("table", { name: "Most matched active scam patterns" }))
	expect(patterns.getByText("First seen")).toBeInTheDocument()
	expect(patterns.getByText("Last seen")).toBeInTheDocument()
	expect(patterns.getByText("3")).toBeInTheDocument()
	const domains = within(screen.getByRole("table", { name: "Most reported look-alike domains" }))
	expect(domains.getByText("parcel-alert.com")).toBeInTheDocument()
	expect(domains.queryByRole("link")).toBeNull()
	fireEvent.change(screen.getByLabelText("Start date"), { target: { value: "2026-11-27" } })
	fireEvent.change(screen.getByLabelText("End date"), { target: { value: "2026-11-29" } })
	fireEvent.click(screen.getByRole("button", { name: "Apply dates" }))
	expect(mockQuery).toHaveBeenLastCalledWith({ startDate: "2026-11-27", endDate: "2026-11-29" })
})

it("shows the navigation item only with scam report view permission", () => {
	expect(
		getAccessibleNavItems({ roles: [], permissions: ["analytics.dashboard.view"] }).map(
			item => item.href
		)
	).not.toContain("/analytics/scam-trends")
	expect(
		getAccessibleNavItems({ roles: [], permissions: ["scam.reports.view"] }).map(item => item.href)
	).toContain("/analytics/scam-trends")
})
