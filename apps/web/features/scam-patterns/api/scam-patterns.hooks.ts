"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import type { ZodType } from "zod"

import {
	ScamPatternIdSchema,
	ScamPatternPageResultSchema,
	type SetScamPatternActivation,
} from "@repo/contracts"

import { ApiError } from "@/core/lib/api-error"
import { env } from "@/env"

const base = `${env.NEXT_PUBLIC_API_BASE_URL}/${env.NEXT_PUBLIC_API_VERSION}/scam/patterns`
const root = ["scam-patterns"] as const

async function request<T>(path: string, schema: ZodType<T>, method = "GET", body?: object) {
	const response = await fetch(base + path, {
		cache: "no-store",
		credentials: "include",
		method,
		...(body && {
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(body),
		}),
	})
	const data: unknown = await response.json().catch(() => null)
	if (!response.ok) {
		const failure = data as { message?: string; error?: { message?: string } } | null
		throw new ApiError(
			response.status,
			failure?.message ?? failure?.error?.message ?? `Request failed (${response.status})`
		)
	}
	return schema.parse(data)
}

export function useScamPatterns(page: number, id?: string) {
	const query = new URLSearchParams({ page: String(page), ...(id && { id }) })
	return useQuery({
		queryKey: [...root, page, id],
		queryFn: () => request(`?${query}`, ScamPatternPageResultSchema),
		retry: (count, error) => count < 2 && !(error instanceof ApiError && error.status < 500),
	})
}

export function useCreateScamPattern() {
	const client = useQueryClient()
	return useMutation({
		mutationFn: (reportId: string) => request("", ScamPatternIdSchema, "POST", { reportId }),
		onSuccess: async (_result, reportId) => {
			await Promise.all([
				client.invalidateQueries({ queryKey: root }),
				client.invalidateQueries({ queryKey: ["scam-reports", "detail", reportId] }),
			])
		},
	})
}

export function useSetScamPatternActivation() {
	const client = useQueryClient()
	return useMutation({
		mutationFn: ({ id, isActive }: SetScamPatternActivation) =>
			request(`/${id}`, ScamPatternIdSchema, "PATCH", { isActive }),
		onSuccess: () => client.invalidateQueries({ queryKey: root }),
	})
}
