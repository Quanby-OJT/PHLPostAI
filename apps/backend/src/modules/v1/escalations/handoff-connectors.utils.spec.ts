import { createHmac } from "node:crypto"

import {
	MAX_DELIVERY_ATTEMPTS,
	retryDelayMs,
	safeDeliveryError,
	safeExternalReference,
	signWebhookPayload,
} from "./handoff-connectors.utils"

describe("ESC-4 webhook delivery helpers", () => {
	it("signs the exact request body with the sha256 HMAC format", () => {
		const body = JSON.stringify({ event: "escalation.created", id: "test-1" })
		const expected = `sha256=${createHmac("sha256", "test-secret").update(body).digest("hex")}`
		expect(signWebhookPayload(body, "test-secret")).toBe(expected)
	})

	it("uses capped exponential retry delays", () => {
		expect(retryDelayMs(1)).toBe(5_000)
		expect(retryDelayMs(2)).toBe(10_000)
		expect(retryDelayMs(20)).toBe(15 * 60_000)
		expect(MAX_DELIVERY_ATTEMPTS).toBe(5)
	})

	it("normalizes external errors so customer or credential values cannot enter logs", () => {
		expect(safeDeliveryError(new Error("Webhook returned HTTP 503 for jane@example.com"))).toBe(
			"Connector returned HTTP 503"
		)
		expect(safeDeliveryError({ responseCode: 535, message: "failed for jane@example.com" })).toBe(
			"SMTP returned response code 535"
		)
		expect(safeDeliveryError(new Error("socket failed for +639171234567"))).toBe(
			"Connector request failed."
		)
		expect(safeDeliveryError(new Error("Secret-store entry MY_SECRET is not available"))).toBe(
			"Webhook secret is not configured."
		)
	})

	it("keeps email addresses and phone numbers out of external references", () => {
		expect(safeExternalReference("ticket-77")).toBe("ticket-77")
		expect(safeExternalReference("customer@example.com")).toBeNull()
		expect(safeExternalReference("+639171234567")).toBeNull()
	})
})
