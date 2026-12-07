import { createHmac } from "node:crypto"

export const MAX_DELIVERY_ATTEMPTS = 5

export function retryDelayMs(attempt: number): number {
	return Math.min(15 * 60_000, 5_000 * 2 ** Math.max(0, attempt - 1))
}

export function signWebhookPayload(body: string, secret: string): string {
	return `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`
}

export function safeExternalReference(value: unknown): string | null {
	if (typeof value !== "string") return null
	const reference = value.trim()
	if (!reference || reference.length > 200) return null
	if (/\b[^\s@]+@[^\s@]+\.[^\s@]+\b/.test(reference)) return null
	if (/(?:\+?\d[\d ().-]{5,}\d)/.test(reference)) return null
	return reference
}

/** Keep third-party error text and any customer or credential data out of logs. */
export function safeDeliveryError(error: unknown): string {
	const message = error instanceof Error ? error.message : ""
	if (
		error &&
		typeof error === "object" &&
		"statusCode" in error &&
		typeof error.statusCode === "number"
	) {
		return `Connector returned HTTP ${error.statusCode}`
	}
	if (
		error &&
		typeof error === "object" &&
		"responseCode" in error &&
		typeof error.responseCode === "number"
	) {
		return `SMTP returned response code ${error.responseCode}`
	}
	const httpStatus = message.match(/Webhook returned HTTP (\d{3})/i)?.[1]
	if (httpStatus) return `Connector returned HTTP ${httpStatus}`
	const smtpStatus = message.match(/SMTP response code: (\d{3})/i)?.[1]
	if (smtpStatus) return `SMTP returned response code ${smtpStatus}`
	if (/secret-store entry/i.test(message)) return "Webhook secret is not configured."
	if (/timeout|timed out|abort/i.test(message)) return "Connector request timed out."
	return "Connector request failed."
}
