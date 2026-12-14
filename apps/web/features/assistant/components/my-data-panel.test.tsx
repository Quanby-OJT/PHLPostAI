import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { ApiError } from "@/core/lib/api-error"

import { MyDataPanel } from "./my-data-panel"

const issueSessionReference = vi.fn()
const downloadMyData = vi.fn()

vi.mock("../api/privacy.client", () => ({
	issueSessionReference: (...args: unknown[]) => issueSessionReference(...args),
	downloadMyData: (...args: unknown[]) => downloadMyData(...args),
}))

/** jsdom has no matchMedia; the panel picks dialog or drawer from the window width. */
function setViewport(width: number) {
	Object.defineProperty(window, "innerWidth", { configurable: true, value: width })
	window.matchMedia = ((query: string) => ({
		matches: false,
		media: query,
		addEventListener: () => {},
		removeEventListener: () => {},
	})) as unknown as typeof window.matchMedia
}

describe("MyDataPanel (ADM-7)", () => {
	beforeEach(() => {
		issueSessionReference.mockReset()
		downloadMyData.mockReset()
		setViewport(1280)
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

	it("opens a new session once when the stored one is gone (data was anonymized)", async () => {
		issueSessionReference
			.mockRejectedValueOnce(new ApiError(401, "Request failed (401)"))
			.mockResolvedValueOnce({ reference: "NEW1-REF2-CODE" })
		const refreshSessionToken = vi.fn().mockResolvedValue("fresh-token")
		const onReferenceIssued = vi.fn()

		render(
			<MyDataPanel
				getSessionToken={async () => "stale-token"}
				refreshSessionToken={refreshSessionToken}
				onReferenceIssued={onReferenceIssued}
				onClose={() => {}}
			/>
		)

		expect(await screen.findByText("NEW1-REF2-CODE")).toBeInTheDocument()
		expect(refreshSessionToken).toHaveBeenCalledTimes(1)
		expect(issueSessionReference).toHaveBeenLastCalledWith("fresh-token")
		expect(onReferenceIssued).toHaveBeenCalledWith({
			token: "fresh-token",
			reference: "NEW1-REF2-CODE",
		})
	})

	it("shows the failure instead of a reference when issuing fails", async () => {
		issueSessionReference.mockRejectedValue(new Error("Invalid or expired customer session"))

		render(<MyDataPanel getSessionToken={async () => "session-token"} onClose={() => {}} />)

		expect(await screen.findByRole("alert")).toHaveTextContent(
			"Your reference could not be created"
		)
	})

	it("reuses the reference issued earlier in this visit instead of asking again", async () => {
		const getSessionToken = vi.fn().mockResolvedValue("session-token")

		render(
			<MyDataPanel
				getSessionToken={getSessionToken}
				onClose={() => {}}
				cachedReference={{ token: "session-token", reference: "7KQ2-M9XD-4TRW" }}
			/>
		)

		expect(await screen.findByText("7KQ2-M9XD-4TRW")).toBeInTheDocument()
		expect(issueSessionReference).not.toHaveBeenCalled()
	})

	it("issues a new reference when the cached one belongs to another session", async () => {
		issueSessionReference.mockResolvedValue({ reference: "NEW1-REF2-ABC3" })
		const onReferenceIssued = vi.fn()

		render(
			<MyDataPanel
				getSessionToken={async () => "session-two"}
				onClose={() => {}}
				cachedReference={{ token: "session-one", reference: "7KQ2-M9XD-4TRW" }}
				onReferenceIssued={onReferenceIssued}
			/>
		)

		expect(await screen.findByText("NEW1-REF2-ABC3")).toBeInTheDocument()
		expect(issueSessionReference).toHaveBeenCalledWith("session-two")
		expect(onReferenceIssued).toHaveBeenCalledWith({
			token: "session-two",
			reference: "NEW1-REF2-ABC3",
		})
	})

	it("shows the API's own message under the reference and hides the hint when issuing fails", async () => {
		issueSessionReference.mockRejectedValue(new ApiError(429, "Request failed (429)"))

		render(<MyDataPanel getSessionToken={async () => "session-token"} onClose={() => {}} />)

		expect(await screen.findByRole("alert")).toHaveTextContent("Request failed (429)")
		expect(screen.queryByText("Keep it safe")).not.toBeInTheDocument()
		expect(screen.getByRole("button", { name: "Download my conversations" })).toBeEnabled()
	})

	it("opens as a dialog and closes with Escape", async () => {
		issueSessionReference.mockResolvedValue({ reference: "7KQ2-M9XD-4TRW" })
		const onClose = vi.fn()
		const user = userEvent.setup()

		render(<MyDataPanel getSessionToken={async () => "session-token"} onClose={onClose} />)

		expect(await screen.findByRole("dialog", { name: "My data" })).toBeInTheDocument()
		await user.keyboard("{Escape}")
		await waitFor(() => expect(onClose).toHaveBeenCalled())
	})

	it("opens as a bottom drawer with a Close button on a narrow screen", async () => {
		setViewport(390)
		// vaul reads pointer capture and the computed transform, which jsdom does not provide.
		Element.prototype.setPointerCapture = () => {}
		Element.prototype.releasePointerCapture = () => {}
		vi.spyOn(window, "getComputedStyle").mockReturnValue({
			transform: "none",
			getPropertyValue: () => "",
		} as unknown as CSSStyleDeclaration)
		issueSessionReference.mockResolvedValue({ reference: "7KQ2-M9XD-4TRW" })
		const onClose = vi.fn()
		const user = userEvent.setup()

		render(<MyDataPanel getSessionToken={async () => "session-token"} onClose={onClose} />)

		expect(await screen.findByText("7KQ2-M9XD-4TRW")).toBeInTheDocument()
		await user.click(screen.getByRole("button", { name: "Close" }))
		expect(onClose).toHaveBeenCalled()
	})
})
