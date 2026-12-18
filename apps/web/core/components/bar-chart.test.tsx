import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { BarChart } from "@/core/components/bar-chart"

describe("BarChart", () => {
	it("labels the chart for assistive technology", () => {
		render(<BarChart label="Inquiry volume" items={[{ label: "Dec 3", value: 4 }]} />)
		expect(screen.getByRole("img", { name: "Inquiry volume" })).toBeInTheDocument()
	})

	it("says so when there is nothing to draw", () => {
		render(<BarChart label="Inquiry volume" items={[]} />)
		expect(screen.getByText("No event data for these filters.")).toBeInTheDocument()
	})
})
