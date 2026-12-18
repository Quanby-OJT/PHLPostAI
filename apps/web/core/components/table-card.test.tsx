import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import { TablePager } from "@/core/components/table-card"

describe("TablePager", () => {
	it("shows the visible range and disables Previous on the first page", () => {
		render(<TablePager offset={0} pageSize={5} total={28} onPrevious={vi.fn()} onNext={vi.fn()} />)
		expect(screen.getByText("Showing 1–5 of 28")).toBeInTheDocument()
		expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled()
		expect(screen.getByRole("button", { name: "Next" })).toBeEnabled()
	})

	it("clamps the range and disables Next on the last page", async () => {
		const onPrevious = vi.fn()
		render(
			<TablePager offset={25} pageSize={5} total={28} onPrevious={onPrevious} onNext={vi.fn()} />
		)
		expect(screen.getByText("Showing 26–28 of 28")).toBeInTheDocument()
		expect(screen.getByRole("button", { name: "Next" })).toBeDisabled()
		await userEvent.click(screen.getByRole("button", { name: "Previous" }))
		expect(onPrevious).toHaveBeenCalledOnce()
	})

	it("shows 0–0 for an empty table", () => {
		render(<TablePager offset={0} pageSize={5} total={0} onPrevious={vi.fn()} onNext={vi.fn()} />)
		expect(screen.getByText("Showing 0–0 of 0")).toBeInTheDocument()
	})
})
