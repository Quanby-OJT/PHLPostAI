"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import type {
	AnalyticsDashboard,
	AnalyticsDashboardFilters,
	AnalyticsOverview,
	DashboardLayout,
	ManagementSummary,
	ManagementSummaryExport,
	ScamTrends,
	ScamTrendsFilters,
} from "@repo/contracts"

import { ApiError } from "@/core/lib/api-error"
import { env } from "@/env"

const API_BASE = `${env.NEXT_PUBLIC_API_BASE_URL}/${env.NEXT_PUBLIC_API_VERSION}`

export function useAnalyticsOverviewQuery(enabled: boolean) {
	return useQuery({
		queryKey: ["analytics", "overview"] as const,
		enabled,
		staleTime: 15_000,
		refetchInterval: 30_000,
		queryFn: async () => {
			const response = await fetch(`${API_BASE}/analytics/overview`, {
				credentials: "include",
				headers: { "Content-Type": "application/json" },
			})
			if (!response.ok) {
				let message = `Request failed (${response.status})`
				try {
					const body = (await response.json()) as { message?: string }
					message = body.message ?? message
				} catch {
					// Keep the HTTP status when the response has no JSON body.
				}
				throw new ApiError(response.status, message)
			}
			return (await response.json()) as AnalyticsOverview
		},
	})
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
	const response = await fetch(`${API_BASE}${path}`, {
		credentials: "include",
		headers: { "Content-Type": "application/json", ...init?.headers },
		...init,
	})
	if (!response.ok) {
		let message = `Request failed (${response.status})`
		try {
			const body = (await response.json()) as { message?: string }
			message = body.message ?? message
		} catch {
			// Keep the HTTP status when the response has no JSON body.
		}
		throw new ApiError(response.status, message)
	}
	return (await response.json()) as T
}

export function useAnalyticsDashboardQuery(filters: AnalyticsDashboardFilters, enabled: boolean) {
	return useQuery({
		queryKey: ["analytics", "dashboard", filters] as const,
		enabled,
		queryFn: () => {
			const params = new URLSearchParams({
				startDate: filters.startDate,
				endDate: filters.endDate,
				...(filters.category ? { category: filters.category } : {}),
				...(filters.language ? { language: filters.language } : {}),
				...(filters.channel ? { channel: filters.channel } : {}),
			})
			return request<AnalyticsDashboard>(`/analytics/dashboard?${params.toString()}`)
		},
	})
}

export function useDashboardLayoutQuery(enabled: boolean) {
	return useQuery({
		queryKey: ["analytics", "dashboard-layout"] as const,
		enabled,
		queryFn: () => request<DashboardLayout>("/analytics/dashboard/layout"),
	})
}

export function useScamTrendsQuery(filters: ScamTrendsFilters) {
	return useQuery({
		queryKey: ["scam", "trends", filters] as const,
		queryFn: () =>
			request<ScamTrends>(
				`/analytics/scam-trends?${new URLSearchParams(filters).toString()}`,
				{
					cache: "no-store",
				}
			),
	})
}

export function useManagementSummariesQuery(enabled: boolean) {
	return useQuery({
		queryKey: ["analytics", "summaries"],
		enabled,
		queryFn: () => request<ManagementSummary[]>("/analytics/summaries"),
	})
}

export function useGenerateManagementSummaryMutation() {
	const client = useQueryClient()
	return useMutation({
		mutationFn: (period: { startDate: string; endDate: string }) =>
			request<ManagementSummary>("/analytics/summaries", {
				method: "POST",
				body: JSON.stringify({ period }),
			}),
		onSuccess: summary => {
			client.setQueryData<ManagementSummary[]>(["analytics", "summaries"], current => [
				summary,
				...(current ?? []).filter(item => item.id !== summary.id),
			])
		},
	})
}

export function useApproveManagementSummaryMutation() {
	const client = useQueryClient()
	return useMutation({
		mutationFn: (input: { id: string; draft: string }) =>
			request<ManagementSummary>("/analytics/summaries/approve", {
				method: "POST",
				body: JSON.stringify(input),
			}),
		onSuccess: summary => {
			client.setQueryData<ManagementSummary[]>(["analytics", "summaries"], current =>
				(current ?? []).map(item => (item.id === summary.id ? summary : item))
			)
		},
	})
}

export function useDiscardManagementSummaryMutation() {
	const client = useQueryClient()
	return useMutation({
		mutationFn: (id: string) =>
			request<ManagementSummary>("/analytics/summaries/discard", {
				method: "POST",
				body: JSON.stringify({ id }),
			}),
		onSuccess: summary => {
			client.setQueryData<ManagementSummary[]>(["analytics", "summaries"], current =>
				(current ?? []).map(item => (item.id === summary.id ? summary : item))
			)
		},
	})
}

export function useExportManagementSummaryMutation() {
	return useMutation({
		mutationFn: (id: string) =>
			request<ManagementSummaryExport>("/analytics/summaries/export", {
				method: "POST",
				body: JSON.stringify({ id }),
			}),
	})
}

export function useSaveDashboardLayoutMutation() {
	const queryClient = useQueryClient()
	return useMutation({
		mutationFn: (layout: DashboardLayout) =>
			request<DashboardLayout>("/analytics/dashboard/layout", {
				method: "PUT",
				body: JSON.stringify(layout),
			}),
		onSuccess: layout => {
			queryClient.setQueryData(["analytics", "dashboard-layout"], layout)
		},
	})
}
