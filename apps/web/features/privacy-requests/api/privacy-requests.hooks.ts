"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import type {
	CreatePrivacyRequest,
	PrivacyRequest,
	PrivacyRequestList,
	PrivacyRequestResult,
} from "@repo/contracts"

import { ApiError } from "@/core/lib/api-error"
import { env } from "@/env"

const API_BASE = `${env.NEXT_PUBLIC_API_BASE_URL}/${env.NEXT_PUBLIC_API_VERSION}`

const LIST_KEY = ["privacy", "requests"] as const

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

export interface DeletionReceipt {
	request: PrivacyRequest
	result: PrivacyRequestResult
	sessionRemoved: boolean
}

async function listRequests(): Promise<PrivacyRequestList> {
	const response = await fetch(`${API_BASE}/privacy/requests`, { credentials: "include" })
	if (!response.ok) throw await parseError(response)
	return (await response.json()) as PrivacyRequestList
}

export function usePrivacyRequests(enabled: boolean) {
	return useQuery({
		queryKey: LIST_KEY,
		queryFn: listRequests,
		enabled,
		retry: false,
	})
}

/** Checks whether a reference matches any data. Returns only `found`. */
export function useLookupReference() {
	return useMutation({
		mutationFn: async (reference: string): Promise<{ found: boolean }> => {
			const response = await fetch(`${API_BASE}/privacy/requests/lookup`, {
				method: "POST",
				credentials: "include",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ reference }),
			})
			if (!response.ok) throw await parseError(response)
			return (await response.json()) as { found: boolean }
		},
	})
}

export function useCreatePrivacyRequest() {
	const queryClient = useQueryClient()
	return useMutation({
		mutationFn: async (input: CreatePrivacyRequest): Promise<PrivacyRequest> => {
			const response = await fetch(`${API_BASE}/privacy/requests`, {
				method: "POST",
				credentials: "include",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(input),
			})
			if (!response.ok) throw await parseError(response)
			return (await response.json()) as PrivacyRequest
		},
		onSuccess: () => {
			void queryClient.invalidateQueries({ queryKey: LIST_KEY })
		},
	})
}

/** Fulfils an access request and saves the file it returns. The request is fulfilled on the server. */
export function useFulfilAccessRequest() {
	const queryClient = useQueryClient()
	return useMutation({
		mutationFn: async (request: PrivacyRequest): Promise<void> => {
			const response = await fetch(`${API_BASE}/privacy/requests/${request.id}/fulfil-access`, {
				method: "POST",
				credentials: "include",
			})
			if (!response.ok) throw await parseError(response)
			const blob = await response.blob()
			const url = URL.createObjectURL(blob)
			const link = document.createElement("a")
			link.href = url
			link.download = `phlpost-access-${request.id}.json`
			document.body.appendChild(link)
			link.click()
			link.remove()
			// Revoking straight after the click can cancel the download in some browsers.
			setTimeout(() => URL.revokeObjectURL(url), 30_000)
		},
		onSuccess: () => {
			void queryClient.invalidateQueries({ queryKey: LIST_KEY })
		},
	})
}

/** Anonymizes the session's data now and returns the counts. */
export function useFulfilDeletionRequest() {
	const queryClient = useQueryClient()
	return useMutation({
		mutationFn: async (request: PrivacyRequest): Promise<DeletionReceipt> => {
			const response = await fetch(`${API_BASE}/privacy/requests/${request.id}/fulfil-delete`, {
				method: "POST",
				credentials: "include",
			})
			if (!response.ok) throw await parseError(response)
			return (await response.json()) as DeletionReceipt
		},
		onSuccess: () => {
			void queryClient.invalidateQueries({ queryKey: LIST_KEY })
		},
	})
}
