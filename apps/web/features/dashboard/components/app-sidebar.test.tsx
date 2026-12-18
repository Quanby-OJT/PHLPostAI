import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, expect, it, vi } from "vitest"

import { SidebarProvider } from "@/core/components/ui/sidebar"

import { AppSidebar } from "./app-sidebar"

let mockPathname = "/dashboard"

vi.mock("next/navigation", () => ({
	usePathname: () => mockPathname,
	useRouter: () => ({}),
}))

vi.mock("@/core/hooks/use-mobile", () => ({
	useIsMobile: () => false,
}))

vi.mock("@/features/auth/api/session.hooks", () => ({
	useSignOutMutation: () => ({ mutate: vi.fn() }),
}))

const user = { name: "Reviewer", email: "reviewer@example.test", image: null }

beforeEach(() => {
	mockPathname = "/dashboard"
})

it("shows the Scam Trends sidebar link to staff who can view scam reports", async () => {
	render(
		<SidebarProvider>
			<AppSidebar
				user={user}
				access={{ status: "loaded", roles: [], permissions: ["scam.reports.view"] }}
			/>
		</SidebarProvider>
	)

	// Only the group holding the current page is open, so open Analytics first.
	await userEvent.click(screen.getByRole("button", { name: "Analytics" }))

	expect(screen.getByRole("link", { name: "Scam Trends" })).toHaveAttribute(
		"href",
		"/analytics/scam-trends"
	)
})

it("hides Scam Trends from staff with dashboard access alone", async () => {
	render(
		<SidebarProvider>
			<AppSidebar
				user={user}
				access={{ status: "loaded", roles: [], permissions: ["analytics.dashboard.view"] }}
			/>
		</SidebarProvider>
	)

	await userEvent.click(screen.getByRole("button", { name: "Analytics" }))

	expect(screen.getByRole("link", { name: "Deflection KPI" })).toBeVisible()
	expect(screen.queryByRole("link", { name: "Scam Trends" })).not.toBeInTheDocument()
})

it("opens the group that holds the current page and leaves the others closed", () => {
	mockPathname = "/scam-reports/abc"

	render(
		<SidebarProvider>
			<AppSidebar
				user={user}
				access={{
					status: "loaded",
					roles: [],
					permissions: ["scam.reports.view", "analytics.dashboard.view"],
				}}
			/>
		</SidebarProvider>
	)

	expect(screen.getByRole("link", { name: "Scam Reports" })).toBeVisible()
	expect(screen.queryByRole("link", { name: "Deflection KPI" })).not.toBeInTheDocument()
})
