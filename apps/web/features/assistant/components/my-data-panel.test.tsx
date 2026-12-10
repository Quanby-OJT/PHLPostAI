import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { MyDataPanel } from "./my-data-panel"

const issueSessionReference = vi.fn()
const downloadMyData = vi.fn()

vi.mock("../api/privacy.client", () => ({
	issueSessionReference: (...args: unknown[]) => issueSessionReference(...args),
	downloadMyData: (...args: unknown[]) => downloadMyData(...args),
}))

describe("MyDataPanel (ADM-7)", () => {
	beforeEach(() => {
		issueSessionReference.mockReset()
		downloadMyData.mockReset()
	})

	it("shows the reference issued for this session, once", async () => {
		issueSessionReference.mockResolvedValue({ reference: "7KQ2-M9XD-4TRW" })
		const getSessionToken = vi.fn().mockResolvedValue("session-token")

		render(<MyDataPanel getSessionToken={getSessionToken} onClose={() => {}} />)

		expect(await screen.findByText("7KQ2-M9XD-4TRW")).toBeInTheDocument()
		expect(issueSessionReference).toHaveBeenCalledTimes(1)
		expect(issueSessionReference).toHaveBeenCalledWith("session-token")
	})

	it("downloads the customer's own conversations with the session token", async () => {
		issueSessionReference.mockResolvedValue({ reference: "7KQ2-M9XD-4TRW" })
		downloadMyData.mockResolvedValue(undefined)
		const user = userEvent.setup()

		render(<MyDataPanel getSessionToken={async () => "session-token"} onClose={() => {}} />)
		await screen.findByText("7KQ2-M9XD-4TRW")
		await user.click(screen.getByRole("button", { name: "Download my conversations" }))

		await waitFor(() => expect(downloadMyData).toHaveBeenCalledWith("session-token"))
	})

	it("shows the failure instead of a reference when issuing fails", async () => {
		issueSessionReference.mockRejectedValue(new Error("Invalid or expired customer session"))

		render(<MyDataPanel getSessionToken={async () => "session-token"} onClose={() => {}} />)

		expect(await screen.findByRole("alert")).toHaveTextContent(
			"Your reference could not be created"
		)
	})
})
