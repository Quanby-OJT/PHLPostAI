import { fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import { Dropzone } from "@/core/components/dropzone"

describe("Dropzone", () => {
	it("shows the title and hint and passes the chosen file on", () => {
		const onChange = vi.fn()
		render(
			<Dropzone
				title="Drop a PDF here or choose a file"
				hint="Up to 25 MB"
				aria-label="Upload document"
				onChange={onChange}
			/>
		)
		expect(screen.getByText("Drop a PDF here or choose a file")).toBeInTheDocument()
		expect(screen.getByText("Up to 25 MB")).toBeInTheDocument()
		const file = new File(["x"], "rates.pdf", { type: "application/pdf" })
		fireEvent.change(screen.getByLabelText("Upload document"), { target: { files: [file] } })
		expect(onChange).toHaveBeenCalledTimes(1)
	})

	it("marks the zone while a file is dragged over it", () => {
		const { container } = render(<Dropzone title="Drop" aria-label="Upload" />)
		const zone = container.querySelector("[data-slot=dropzone]")!
		fireEvent.dragEnter(screen.getByLabelText("Upload"))
		expect(zone).toHaveAttribute("data-dragging", "true")
		fireEvent.dragLeave(screen.getByLabelText("Upload"))
		expect(zone).not.toHaveAttribute("data-dragging")
	})

	it("cannot be used while disabled", () => {
		render(<Dropzone title="Drop" aria-label="Upload" disabled />)
		expect(screen.getByLabelText("Upload")).toBeDisabled()
	})
})
