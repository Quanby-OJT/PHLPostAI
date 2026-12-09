import { ApiError } from "@/core/lib/api-error"
import { env } from "@/env"

const API_BASE = `${env.NEXT_PUBLIC_API_BASE_URL}/${env.NEXT_PUBLIC_API_VERSION}`

/** The same header the rest of the public chat uses (see assistant.client.ts). */
const SESSION_HEADER = "x-customer-session"

async function parseError(response: Response): Promise<ApiError> {
	let message = `Request failed (${response.status})`
	try {
		const body = (await response.json()) as { message?: string }
		message = body?.message ?? message
	} catch {
		// ignore non-JSON error bodies
	}
	return new ApiError(response.status, message)
}

/** Issues a Session Reference for this chat session. A new one replaces the previous one. */
export async function issueSessionReference(sessionToken: string): Promise<{ reference: string }> {
	const response = await fetch(`${API_BASE}/customer/privacy/reference`, {
		method: "POST",
		cache: "no-store",
		headers: { [SESSION_HEADER]: sessionToken },
	})
	if (!response.ok) throw await parseError(response)
	return (await response.json()) as { reference: string }
}

/** Saves the customer's own conversations from this browser as a JSON file. */
export async function downloadMyData(sessionToken: string): Promise<void> {
	const response = await fetch(`${API_BASE}/customer/privacy/data`, {
		cache: "no-store",
		headers: { [SESSION_HEADER]: sessionToken },
	})
	if (!response.ok) throw await parseError(response)
	const blob = await response.blob()
	const url = URL.createObjectURL(blob)
	const link = document.createElement("a")
	link.href = url
	link.download = "phlpost-my-data.json"
	document.body.appendChild(link)
	link.click()
	link.remove()
	setTimeout(() => URL.revokeObjectURL(url), 30_000)
}
