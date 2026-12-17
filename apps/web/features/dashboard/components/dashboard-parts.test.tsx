import { DashboardSpeed01Icon } from "@hugeicons/core-free-icons"
import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import {
	BarList,
	dayLabels,
	Panel,
	ShareBar,
	StatCard,
} from "@/features/dashboard/components/dashboard-parts"

describe("dayLabels", () => {
	it("names the month on the first day and whenever it changes", () => {
		expect(dayLabels(["2026-11-30", "2026-12-01", "2026-12-02"])).toEqual(["Nov 30", "Dec 1", "2"])
	})
})

describe("Panel", () => {
	it("shows the title, the description and its content", () => {
		render(
			<Panel title="Inquiry volume" description="Per day">
				<p>content</p>
			</Panel>
		)
		expect(screen.getByText("Inquiry volume")).toBeInTheDocument()
		expect(screen.getByText("Per day")).toBeInTheDocument()
		expect(screen.getByText("content")).toBeInTheDocument()
	})
})

describe("StatCard", () => {
	it("shows the value and a dash when it failed to load", () => {
		const { rerender } = render(
			<StatCard icon={DashboardSpeed01Icon} label="Today" value={9} hint="As of today" />
		)
		expect(screen.getByText("9")).toBeInTheDocument()
		rerender(
			<StatCard icon={DashboardSpeed01Icon} label="Today" value={undefined} hint="x" isError />
		)
		expect(screen.getByText("Failed to load")).toBeInTheDocument()
	})
})

describe("BarList and ShareBar", () => {
	it("say so when there is nothing to show", () => {
		render(
			<>
				<BarList label="By category" items={[]} />
				<ShareBar label="By language" items={[]} />
			</>
		)
		expect(screen.getAllByText("No event data for these filters.")).toHaveLength(2)
	})

	it("show each label with its value or share", () => {
		render(
			<>
				<BarList label="By category" items={[{ label: "Tracking", value: 63 }]} />
				<ShareBar
					label="By language"
					items={[
						{ label: "en", value: 3 },
						{ label: "fil", value: 1 },
					]}
				/>
			</>
		)
		expect(screen.getByText("Tracking")).toBeInTheDocument()
		expect(screen.getByText("63")).toBeInTheDocument()
		expect(screen.getByText("75%")).toBeInTheDocument()
	})
})
