"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import type { KnowledgeGapRebuildResponse, KnowledgeGapStatus } from "@repo/contracts"

import { ApiError } from "@/core/lib/api-error"
import { env } from "@/env"

const API_BASE = `${env.NEXT_PUBLIC_API_BASE_URL}/${env.NEXT_PUBLIC_API_VERSION}`

export interface KnowledgeGapUi {
	id: string
	label: string
	category: string
	language: string
	questionCount: number
	examplesMasked: string[]
	status: KnowledgeGapStatus
	draftArticleId: string | null
	updatedAt: string
}

export const knowledgeGapKeys = {
	list: ["knowledge-gaps", "list"] as const,
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
	const response = await fetch(`${API_BASE}${path}`, {
		...init,
		credentials: "include",
		headers: { "Content-Type": "application/json", ...init?.headers },
	})
	if (!response.ok) {
		let message = `Request failed (${response.status})`
		try {
			const body = (await response.json()) as { message?: string }
			message = body?.message ?? message
		} catch {
			// non-JSON error body
		}
		throw new ApiError(response.status, message)
	}
	return (await response.json()) as T
}

export function useKnowledgeGapsQuery() {
	return useQuery<KnowledgeGapUi[], Error>({
		queryKey: knowledgeGapKeys.list,
		queryFn: () => apiFetch<KnowledgeGapUi[]>("/knowledge/gaps"),
		retry: (failureCount, error) =>
			!(error instanceof ApiError && error.status === 403) && failureCount < 3,
	})
}

export function useRebuildKnowledgeGapsMutation() {
	const queryClient = useQueryClient()
	return useMutation<KnowledgeGapRebuildResponse, Error, void>({
		mutationFn: () =>
			apiFetch<KnowledgeGapRebuildResponse>("/knowledge/gaps/rebuild", {
				method: "POST",
				body: "{}",
			}),
		onSettled: () => queryClient.invalidateQueries({ queryKey: knowledgeGapKeys.list }),
	})
}

export interface KnowledgeGapDraftUi {
	gap: KnowledgeGapUi
	articleId: string
}

export function useDraftFromGapMutation() {
	const queryClient = useQueryClient()
	return useMutation<KnowledgeGapDraftUi, Error, string>({
		mutationFn: id =>
			apiFetch<KnowledgeGapDraftUi>(`/knowledge/gaps/${encodeURIComponent(id)}/draft`, {
				method: "POST",
				body: "{}",
			}),
		onSettled: () => queryClient.invalidateQueries({ queryKey: knowledgeGapKeys.list }),
	})
}
