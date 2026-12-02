import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, describe, expect, it, vi } from "vitest"

import type { ConnectorsOverviewUi } from "@/features/tracking-connectors/api/connectors.hooks"

import { ConnectorsView } from "./connectors-view"

const mutateAsync = vi.fn()
let overview: ConnectorsOverviewUi

vi.mock("@/features/tracking-connectors/api/connectors.hooks", () => ({
	useConnectorsQuery: () => ({ data: overview, isPending: false, isError: false }),
	useUpdateConnectorSettingsMutation: () => ({ mutateAsync, isPending: false }),
}))

describe("ConnectorsView (TRK-3)", () => {
	beforeEach(() => {
		mutateAsync.mockReset().mockResolvedValue({})
		overview = {
			windowHours: 24,
			settings: {
				activeConnector: "mock",
				timeoutMs: 5000,
				credentialsRef: "TRACKING_PHLPOST_API_KEY",
				breakerWaitSeconds: 60,
				cacheSeconds: 60,
			},
			connectors: [
				{
					code: "mock",
					active: true,
					breaker: "open",
					consecutiveFailures: 5,
					openedAt: "2026-12-01T08:00:00Z",
					calls: 20,
					successRate: 0.75,
					medianLatencyMs: 40,
					p95LatencyMs: 900,
					lastError: { message: "No answer within 5000ms", at: "2026-12-01T08:00:00Z" },
				},
			],
		}
	})

	it("AC3: shows status, success rate, latency percentiles and the last error", () => {
		render(<ConnectorsView />)

		expect(screen.getByText("Breaker: Open")).toBeInTheDocument()
		expect(screen.getByText("75% of 20")).toBeInTheDocument()
		expect(screen.getByText("40 ms")).toBeInTheDocument()
		expect(screen.getByText("900 ms")).toBeInTheDocument()
		expect(screen.getByText(/No answer within 5000ms/)).toBeInTheDocument()
	})

	it("AC4: saves the timeout and credentials reference", async () => {
		const user = userEvent.setup()
		render(<ConnectorsView />)

		await user.clear(screen.getByLabelText("Timeout (ms)"))
		await user.type(screen.getByLabelText("Timeout (ms)"), "3000")
		await user.click(screen.getByRole("button", { name: "Save settings" }))

		expect(mutateAsync).toHaveBeenCalledWith({
			activeConnector: "mock",
			timeoutMs: 3000,
			credentialsRef: "TRACKING_PHLPOST_API_KEY",
			breakerWaitSeconds: 60,
			cacheSeconds: 60,
		})
		expect(await screen.findByRole("status")).toHaveTextContent("Saved")
	})

	it("refuses an out-of-range timeout before saving", async () => {
		const user = userEvent.setup()
		render(<ConnectorsView />)

		await user.clear(screen.getByLabelText("Timeout (ms)"))
		await user.type(screen.getByLabelText("Timeout (ms)"), "10")
		await user.click(screen.getByRole("button", { name: "Save settings" }))

		expect(mutateAsync).not.toHaveBeenCalled()
	})
})
