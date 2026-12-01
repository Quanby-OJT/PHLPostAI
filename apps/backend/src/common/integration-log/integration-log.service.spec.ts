import { sanitizeIntegrationError } from "./integration-log.service"

jest.mock("@/common/database/database.client", () => ({ db: {} }))

describe("sanitizeIntegrationError (TRK-3)", () => {
	it.each([
		["Unknown item RR123456789PH", "Unknown item [redacted]"],
		["Rejected juan@example.com", "Rejected [redacted]"],
		["Account 0917-123-4567 locked", "Account [redacted] locked"],
	])("removes personal data from %s", (message, expected) => {
		expect(sanitizeIntegrationError(message)).toBe(expected)
	})

	it("keeps ordinary errors readable", () => {
		expect(sanitizeIntegrationError("No answer within 5000ms")).toBe("No answer within 5000ms")
	})

	it("caps the length", () => {
		expect(sanitizeIntegrationError("x".repeat(1000))).toHaveLength(300)
	})
})
