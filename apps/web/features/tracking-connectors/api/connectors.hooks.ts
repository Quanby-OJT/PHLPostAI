"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import type {
	BreakerState,
	TrackingConnectorSettings,
	UpdateTrackingConnectorSettingsRequest,
} from "@repo/contracts"

import { ApiError } from "@/core/lib/api-error"
import { env } from "@/env"

const API_BASE = `${env.NEXT_PUBLIC_API_BASE_URL}/${env.NEXT_PUBLIC_API_VERSION}`

export interface ConnectorHealthUi {
	code: string
	active: boolean
	breaker: BreakerState
	consecutiveFailures: number
	openedAt: string | null
	calls: number
	successRate: number | null
	medianLatencyMs: number | null
	p95LatencyMs: number | null
	lastError: { message: string; at: string } | null
}

export interface ConnectorsOverviewUi {
	windowHours: number
	settings: TrackingConnectorSettings
	connectors: ConnectorHealthUi[]
}

export const connectorKeys = {
	overview: ["tracking-connectors", "overview"] as const,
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

export function useConnectorsQuery() {
	return useQuery<ConnectorsOverviewUi, Error>({
		queryKey: connectorKeys.overview,
		queryFn: () => apiFetch<ConnectorsOverviewUi>("/tracking/connectors"),
		retry: (failureCount, error) =>
			!(error instanceof ApiError && error.status === 403) && failureCount < 3,
		refetchInterval: 15_000,
	})
}

export function useUpdateConnectorSettingsMutation() {
	const queryClient = useQueryClient()
	return useMutation<TrackingConnectorSettings, Error, UpdateTrackingConnectorSettingsRequest>({
		mutationFn: input =>
			apiFetch<TrackingConnectorSettings>("/tracking/connectors/settings", {
				method: "PUT",
				body: JSON.stringify(input),
			}),
		onSettled: () => queryClient.invalidateQueries({ queryKey: connectorKeys.overview }),
	})
}
