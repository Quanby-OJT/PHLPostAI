import { HandoffConnectorsService } from "./handoff-connectors.service"

const mockDbSelect = jest.fn()
const mockDbTransaction = jest.fn()
const mockAudit = { writeAudit: jest.fn().mockResolvedValue(undefined) }
const mockIntegrationLog = { record: jest.fn().mockResolvedValue(undefined) }
const mockSendMail = jest.fn()
const mockCreateTransport = jest.fn()

jest.mock("@/common/database/database.client", () => ({
	db: {
		select: (...args: unknown[]) => mockDbSelect(...args),
		transaction: (callback: (tx: unknown) => Promise<unknown>) => mockDbTransaction(callback),
	},
}))
jest.mock("@repo/contracts", () => ({
	HandoffConnectorTestResponseSchema: { parse: (value: unknown) => value },
}))
jest.mock("@repo/auth", () => ({ authEnv: { APP_WEB_URL: "https://staff.example.com" } }))
jest.mock("@repo/auth/mailer", () => ({
	createTransport: (...args: unknown[]) => mockCreateTransport(...args),
	sendMail: (...args: unknown[]) => mockSendMail(...args),
}))

describe("HandoffConnectorsService test delivery", () => {
	let service: HandoffConnectorsService
	const originalFetch = global.fetch

	beforeEach(() => {
		jest.clearAllMocks()
		service = new HandoffConnectorsService(mockAudit as never, mockIntegrationLog as never)
		process.env.PHLPOST_ESCALATION_WEBHOOK_SECRET = "unit-test-secret"
	})

	afterAll(() => {
		global.fetch = originalFetch
		delete process.env.PHLPOST_ESCALATION_WEBHOOK_SECRET
	})

	it("sends a signed webhook test and returns its HTTP response and external reference", async () => {
		const connector = {
			code: "webhook",
			kind: "webhook",
			config: {
				url: "https://helpdesk.example.com/hook",
				secretRef: "PHLPOST_ESCALATION_WEBHOOK_SECRET",
			},
			isEnabled: true,
		}
		mockDbSelect.mockReturnValue({
			from: () => ({ where: () => ({ limit: async () => [connector] }) }),
		})
		global.fetch = jest.fn().mockResolvedValue(
			new Response(JSON.stringify({ id: "ticket-77" }), {
				status: 201,
				headers: { "content-type": "application/json" },
			})
		)

		const result = await service.test("webhook", "admin-1")

		expect(result).toMatchObject({ ok: true, statusCode: 201 })
		const [url, init] = (global.fetch as jest.Mock).mock.calls[0] as [string, RequestInit]
		expect(url).toBe("https://helpdesk.example.com/hook")
		expect(init.redirect).toBe("error")
		const body = JSON.parse(String(init.body)) as Record<string, unknown>
		expect(body).toMatchObject({
			event: "escalation.test",
			reason: "Test handoff",
			category: "other",
		})
		expect(body).not.toHaveProperty("contact")
		expect((init.headers as Record<string, string>)["x-phlpost-signature"]).toMatch(
			/^sha256=[a-f0-9]{64}$/
		)
		expect(mockIntegrationLog.record).toHaveBeenCalledWith(
			expect.objectContaining({ outcome: "success" })
		)
		expect(mockAudit.writeAudit).toHaveBeenCalledWith(
			expect.objectContaining({ action: "escalations.connector.tested" })
		)
	})

	it("records a safe failure result and response code without exposing provider response text", async () => {
		mockDbSelect.mockReturnValue({
			from: () => ({
				where: () => ({
					limit: async () => [
						{
							code: "webhook",
							kind: "webhook",
							config: {
								url: "https://helpdesk.example.com/hook",
								secretRef: "PHLPOST_ESCALATION_WEBHOOK_SECRET",
							},
							isEnabled: true,
						},
					],
				}),
			}),
		})
		global.fetch = jest
			.fn()
			.mockResolvedValue(new Response("private@example.com +639171234567", { status: 503 }))

		const result = await service.test("webhook", "admin-1")

		expect(result).toEqual({ ok: false, statusCode: 503, message: "Connector returned HTTP 503" })
		expect(JSON.stringify(mockIntegrationLog.record.mock.calls)).not.toMatch(
			/private@example|639171234567/
		)
	})
	it("marks an after-hours escalation pushed when a connector succeeds even if another delivery fails", async () => {
		const select = jest.fn()
		const update = jest.fn().mockReturnValue({ set: () => ({ where: async () => [] }) })
		const tx = { select, update }
		mockDbTransaction.mockImplementation((callback: (tx: unknown) => Promise<unknown>) =>
			callback(tx)
		)
		select
			.mockReturnValueOnce({
				from: () => ({ where: async () => [{ status: "delivered" }, { status: "failed" }] }),
			})
			.mockReturnValueOnce({
				from: () => ({ where: () => ({ for: async () => [{ status: "contact_captured" }] }) }),
			})

		await (
			service as unknown as { markPushedExternal: (id: string) => Promise<void> }
		).markPushedExternal("esc-1")

		expect(update).toHaveBeenCalled()
		expect(mockAudit.writeAudit).toHaveBeenCalledWith(
			expect.objectContaining({
				action: "escalations.pushed_external",
				before: { status: "contact_captured" },
				after: { status: "pushed_external" },
			}),
			tx
		)
	})
})
