"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import type { RetentionPreview, RetentionSettings } from "@repo/contracts"

import { ApiError } from "@/core/lib/api-error"
import { env } from "@/env"

const API_BASE = `${env.NEXT_PUBLIC_API_BASE_URL}/${env.NEXT_PUBLIC_API_VERSION}`

export const RETENTION_SETTINGS_KEY = ["retention", "settings"] as const
export const RETENTION_PREVIEW_KEY = ["retention", "preview"] as const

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

export function isRetentionPermissionError(error: unknown): boolean {
	return error instanceof ApiError && error.status === 403
}

export function useRetentionSettings(enabled = true) {
	return useQuery({
		queryKey: RETENTION_SETTINGS_KEY,
		enabled,
		retry: false,
		queryFn: async (): Promise<RetentionSettings> => {
			const response = await fetch(`${API_BASE}/retention/settings`, { credentials: "include" })
			if (!response.ok) throw await parseError(response)
			return (await response.json()) as RetentionSettings
		},
	})
}

export function useUpdateRetentionSettings() {
	const queryClient = useQueryClient()
	return useMutation({
		mutationFn: async (input: RetentionSettings): Promise<RetentionSettings> => {
			const response = await fetch(`${API_BASE}/retention/settings`, {
				method: "PUT",
				credentials: "include",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(input),
			})
			if (!response.ok) throw await parseError(response)
			return (await response.json()) as RetentionSettings
		},
		onSuccess: data => {
			queryClient.setQueryData(RETENTION_SETTINGS_KEY, data)
			void queryClient.invalidateQueries({ queryKey: RETENTION_PREVIEW_KEY })
		},
	})
}

/** What the next run would remove. Read-only: nothing is changed by asking. */
export function useRetentionPreview(enabled = true) {
	return useQuery({
		queryKey: RETENTION_PREVIEW_KEY,
		enabled,
		retry: false,
		queryFn: async (): Promise<RetentionPreview> => {
			const response = await fetch(`${API_BASE}/retention/preview`, { credentials: "include" })
			if (!response.ok) throw await parseError(response)
			return (await response.json()) as RetentionPreview
		},
	})
}

/** Sets or clears the legal hold on one Conversation (settings.retention.manage). */
export function useSetLegalHold() {
	const queryClient = useQueryClient()
	return useMutation({
		mutationFn: async (input: {
			id: string
			held: boolean
		}): Promise<{ id: string; legalHold: boolean }> => {
			const response = await fetch(`${API_BASE}/conversations/${input.id}/legal-hold`, {
				method: "PUT",
				credentials: "include",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(input),
			})
			if (!response.ok) throw await parseError(response)
			return (await response.json()) as { id: string; legalHold: boolean }
		},
		onSuccess: () => {
			void queryClient.invalidateQueries({ queryKey: RETENTION_PREVIEW_KEY })
		},
	})
}
