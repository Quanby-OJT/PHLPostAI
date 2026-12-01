"use client"

import { useQuery } from "@tanstack/react-query"

import type { AuditExport, AuditExportRequest, AuditPage, AuditSearch } from "@repo/contracts"

import { ApiError } from "@/core/lib/api-error"
import { env } from "@/env"

const API_BASE = `${env.NEXT_PUBLIC_API_BASE_URL}/${env.NEXT_PUBLIC_API_VERSION}`

export function isAuditPermissionError(error: unknown): boolean {
	return error instanceof ApiError && error.status === 403
}

async function parseError(response: Response): Promise<ApiError> {
	let message = `Request failed (${response.status})`
	try {
		const body = (await response.json()) as { message?: string; error?: { message?: string } }
		message = body?.message ?? body?.error?.message ?? message
	} catch {
		// ignore non-JSON error bodies
	}
	return new ApiError(response.status, message)
}

async function searchAudit(input: AuditSearch): Promise<AuditPage> {
	const response = await fetch(`${API_BASE}/audit/entries/search`, {
		method: "POST",
		credentials: "include",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(input),
	})
	if (!response.ok) throw await parseError(response)
	return (await response.json()) as AuditPage
}

/** Runs one search. Disabled until the reviewer applies filters (`input` set). */
export function useAuditSearch(input: AuditSearch | null) {
	return useQuery({
		queryKey: ["audit", "search", input],
		queryFn: () => searchAudit(input as AuditSearch),
		enabled: input !== null,
		retry: false,
	})
}

/** Exports the filtered entries and starts a browser download of the file. */
export async function exportAudit(input: AuditExportRequest): Promise<void> {
	const response = await fetch(`${API_BASE}/audit/entries/export`, {
		method: "POST",
		credentials: "include",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(input),
	})
	if (!response.ok) throw await parseError(response)
	const file = (await response.json()) as AuditExport
	const blob = new Blob([file.content], { type: `${file.contentType};charset=utf-8` })
	const url = URL.createObjectURL(blob)
	const link = document.createElement("a")
	link.href = url
	link.download = file.filename
	document.body.appendChild(link)
	link.click()
	link.remove()
	URL.revokeObjectURL(url)
}
