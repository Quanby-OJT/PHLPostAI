import { render, screen } from "@testing-library/react"
import { expect, it, vi } from "vitest"

import { SidebarProvider } from "@/core/components/ui/sidebar"

import { AppSidebar } from "./app-sidebar"

vi.mock("next/navigation", () => ({
	usePathname: () => "/dashboard",
	useRouter: () => ({}),
}))

vi.mock("@/core/hooks/use-mobile", () => ({
	useIsMobile: () => false,
}))

vi.mock("@/features/auth/api/session.hooks", () => ({
	useSignOutMutation: () => ({ mutate: vi.fn() }),
}))

const user = { name: "Reviewer", email: "reviewer@example.test", image: null }

it("shows the Scam Trends sidebar link to staff who can view scam reports", () => {
	render(
		<SidebarProvider>
			<AppSidebar
				user={user}
				access={{ status: "loaded", roles: [], permissions: ["scam.reports.view"] }}
			/>
		</SidebarProvider>
	)

	expect(screen.getByRole("button", { name: "Analytics" })).toBeVisible()
	expect(screen.getByRole("link", { name: "Scam Trends" })).toHaveAttribute(
		"href",
		"/analytics/scam-trends"
	)
})

it("hides Scam Trends from staff with dashboard access alone", () => {
	render(
		<SidebarProvider>
			<AppSidebar
				user={user}
				access={{ status: "loaded", roles: [], permissions: ["analytics.dashboard.view"] }}
			/>
		</SidebarProvider>
	)

	expect(screen.getByRole("link", { name: "Deflection KPI" })).toBeVisible()
	expect(screen.queryByRole("link", { name: "Scam Trends" })).not.toBeInTheDocument()
})
