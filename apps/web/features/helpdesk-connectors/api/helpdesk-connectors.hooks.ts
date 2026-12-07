"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import {
	HandoffConnectorsResponseSchema,
	type HandoffConnector,
	type HandoffConnectorsResponse,
	type HandoffConnectorTestResponse,
} from "@repo/contracts"

import { ApiError } from "@/core/lib/api-error"
import { env } from "@/env"

const API_BASE = `${env.NEXT_PUBLIC_API_BASE_URL}/${env.NEXT_PUBLIC_API_VERSION}`

const keys = { overview: ["helpdesk-connectors", "overview"] as const }

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
	const response = await fetch(`${API_BASE}${path}`, {
		...init,
		credentials: "include",
		headers: { "Content-Type": "application/json", ...init?.headers },
	})
	if (!response.ok) {
		let message = `Request failed (${response.status})`
		try {
			message = ((await response.json()) as { message?: string }).message ?? message
		} catch {
			// Non-JSON error body.
		}
		throw new ApiError(response.status, message)
	}
	return (await response.json()) as T
}

export function useHelpdeskConnectorsQuery() {
	return useQuery<HandoffConnectorsResponse, Error>({
		queryKey: keys.overview,
		queryFn: async () =>
			HandoffConnectorsResponseSchema.parse(await apiFetch<unknown>("/escalations/connectors")),
		retry: (count, error) => !(error instanceof ApiError && error.status === 403) && count < 3,
		refetchInterval: 10_000,
	})
}

export function useSaveHelpdeskConnectorMutation() {
	const client = useQueryClient()
	return useMutation<HandoffConnector, Error, { code: HandoffConnector["code"]; body: unknown }>({
		mutationFn: ({ code, body }) =>
			apiFetch(`/escalations/connectors/${code}`, { method: "PUT", body: JSON.stringify(body) }),
		onSettled: () => client.invalidateQueries({ queryKey: keys.overview }),
	})
}

export function useTestHelpdeskConnectorMutation() {
	const client = useQueryClient()
	return useMutation<HandoffConnectorTestResponse, Error, HandoffConnector["code"]>({
		mutationFn: code => apiFetch(`/escalations/connectors/${code}/test`, { method: "POST" }),
		onSettled: () => client.invalidateQueries({ queryKey: keys.overview }),
	})
}
