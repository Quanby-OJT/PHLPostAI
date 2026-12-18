import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { Badge } from "@/core/components/ui/badge"

describe("Badge", () => {
	it("renders the status colours and an optional dot", () => {
		const { container } = render(
			<Badge variant="success" dot>
				Approved
			</Badge>
		)
		const badge = screen.getByText("Approved")
		expect(badge).toHaveClass("bg-success-soft", "text-success")
		expect(container.querySelector("span[aria-hidden]")).not.toBeNull()
	})

	it("has no dot by default", () => {
		const { container } = render(<Badge variant="warning">In review</Badge>)
		expect(container.querySelector("span[aria-hidden]")).toBeNull()
	})
})
