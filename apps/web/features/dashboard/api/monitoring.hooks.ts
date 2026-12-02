"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import type { MonitoringReport, MonitoringRequest, MonitoringSettings } from "@repo/contracts"

import { ApiError } from "@/core/lib/api-error"
import { env } from "@/env"

const API_BASE = `${env.NEXT_PUBLIC_API_BASE_URL}/${env.NEXT_PUBLIC_API_VERSION}`

async function request<T>(path: string, init?: RequestInit): Promise<T> {
	const response = await fetch(`${API_BASE}${path}`, {
		credentials: "include",
		headers: { "Content-Type": "application/json", ...init?.headers },
		...init,
	})
	if (!response.ok) {
		let message = `Request failed (${response.status})`
		try {
			message = ((await response.json()) as { message?: string }).message ?? message
		} catch {
			// Keep the HTTP status when the response has no JSON body.
		}
		throw new ApiError(response.status, message)
	}
	return (await response.json()) as T
}

export function useMonitoringReportQuery(filters: MonitoringRequest, enabled: boolean) {
	return useQuery({
		queryKey: ["analytics", "monitoring", filters] as const,
		enabled,
		queryFn: () => {
			const params = new URLSearchParams({ from: filters.from, to: filters.to })
			if (filters.groupBy) params.set("groupBy", filters.groupBy)
			return request<MonitoringReport>(`/analytics/monitoring?${params}`)
		},
	})
}

export function useMarkInaccurateMutation() {
	const client = useQueryClient()
	return useMutation({
		mutationFn: (input: { messageId: string; note: string }) =>
			request<{ messageId: string; flaggedAt: string }>("/analytics/monitoring/inaccurate", {
				method: "POST",
				body: JSON.stringify(input),
			}),
		onSuccess: () => client.invalidateQueries({ queryKey: ["analytics", "monitoring"] }),
	})
}

export function useSaveMonitoringSettingsMutation() {
	const client = useQueryClient()
	return useMutation({
		mutationFn: (input: MonitoringSettings) =>
			request<MonitoringSettings>("/analytics/monitoring/settings", {
				method: "PUT",
				body: JSON.stringify(input),
			}),
		onSuccess: () => client.invalidateQueries({ queryKey: ["analytics", "monitoring"] }),
	})
}
