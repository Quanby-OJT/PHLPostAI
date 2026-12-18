import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { DiffBlock } from "@/core/components/diff-block"

describe("DiffBlock", () => {
	it("marks removed lines with a minus and added lines with a plus", () => {
		render(
			<DiffBlock
				label="Changes"
				lines={[
					{ kind: "removed", text: 'role: "Editor"' },
					{ kind: "added", text: 'role: "Lead"' },
				]}
			/>
		)
		const block = screen.getByLabelText("Changes")
		expect(block).toHaveTextContent('- role: "Editor"')
		expect(block).toHaveTextContent('+ role: "Lead"')
		expect(block.querySelector("[data-kind=removed]")).toBeInTheDocument()
		expect(block.querySelector("[data-kind=added]")).toBeInTheDocument()
	})
})
