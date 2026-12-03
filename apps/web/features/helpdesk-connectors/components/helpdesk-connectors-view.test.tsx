import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, expect, it, vi } from "vitest"

import { HelpdeskConnectorsView } from "./helpdesk-connectors-view"

const mocks = vi.hoisted(() => ({
	query: {
		isPending: false,
		isError: false,
		data: {
			connectors: [
				{
					code: "webhook",
					kind: "webhook",
					enabled: true,
					url: "https://helpdesk.example.com/hooks",
					secretRef: "PHLPOST_ESCALATION_WEBHOOK_SECRET",
				},
				{ code: "email", kind: "email", enabled: false, to: "support@example.com" },
			],
			recentDeliveries: [
				{
					id: "delivery-1",
					escalationId: "escalation-1",
					connectorCode: "webhook",
					status: "delivered",
					attempts: 1,
					externalRef: "ticket-12",
					lastError: null,
					updatedAt: "2026-12-03T00:00:00.000Z",
					reason: "I still need help",
					escalationStatus: "pushed_external",
				},
			],
		},
	},
	save: { mutateAsync: vi.fn(), isPending: false },
	test: {
		mutate: vi.fn(),
		isPending: false,
		isError: false,
		data: { ok: true, statusCode: 201, message: "Test delivery completed." },
	},
}))

vi.mock("@/features/helpdesk-connectors/api/helpdesk-connectors.hooks", () => ({
	useHelpdeskConnectorsQuery: () => mocks.query,
	useSaveHelpdeskConnectorMutation: () => mocks.save,
	useTestHelpdeskConnectorMutation: () => mocks.test,
}))

beforeEach(() => {
	vi.clearAllMocks()
})

it("shows external escalation state and reference and reports the webhook response code", async () => {
	const user = userEvent.setup()
	render(<HelpdeskConnectorsView />)

	expect(screen.getByText(/pushed_external/)).toBeInTheDocument()
	expect(screen.getByText("External reference: ticket-12")).toBeInTheDocument()
	await user.click(screen.getAllByRole("button", { name: "Send test" })[0]!)
	expect(mocks.test.mutate).toHaveBeenCalledWith("webhook")
	expect(screen.getByText("Test delivery completed. (HTTP 201)")).toBeInTheDocument()
})
