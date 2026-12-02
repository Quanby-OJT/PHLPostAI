import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import { useScamPatterns, useSetScamPatternActivation } from "../api/scam-patterns.hooks"
import { ScamPatternsView } from "./scam-patterns-view"

vi.mock("../api/scam-patterns.hooks", () => ({
	useScamPatterns: vi.fn(),
	useSetScamPatternActivation: vi.fn(),
}))

describe("Scam Patterns", () => {
	it.each([true, false])(
		"shows matching activity and edits an active=%s pattern",
		async isActive => {
			const pattern = {
				id: "0f41379d-8c99-4be1-87c5-8b18756150c8",
				title: "Confirmed scam · redelivery fee",
				firstSeen: "2026-11-30T02:00:00.000Z",
				lastSeen: "2026-12-01T02:00:00.000Z",
				matchCount: 7,
				isActive,
			}
			const mutate = vi.fn()
			vi.mocked(useScamPatterns).mockReturnValue({
				data: { patterns: [pattern], hasNextPage: false },
			} as ReturnType<typeof useScamPatterns>)
			vi.mocked(useSetScamPatternActivation).mockReturnValue({
				mutate,
			} as unknown as ReturnType<typeof useSetScamPatternActivation>)
			const { container } = render(<ScamPatternsView id={pattern.id} />)
			expect(screen.getByRole("columnheader", { name: "Matching submissions" })).toBeInTheDocument()
			expect(screen.getByRole("cell", { name: "7" })).toBeInTheDocument()
			expect(container.querySelectorAll("time")[0]).toHaveAttribute("datetime", pattern.firstSeen)
			expect(container.querySelectorAll("time")[1]).toHaveAttribute("datetime", pattern.lastSeen)
			await userEvent.click(
				screen.getByRole("button", { name: isActive ? "Deactivate" : "Activate" })
			)
			expect(mutate).toHaveBeenCalledWith({ id: pattern.id, isActive: !isActive })
		}
	)
})
