"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import type { CreateExportBundleRequest, ExportBundle, ExportBundleList } from "@repo/contracts"

import { ApiError } from "@/core/lib/api-error"
import { env } from "@/env"

import { isInFlight } from "../lib/export-status"

const API_BASE = `${env.NEXT_PUBLIC_API_BASE_URL}/${env.NEXT_PUBLIC_API_VERSION}`

const LIST_KEY = ["exports", "bundles"] as const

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

async function listBundles(): Promise<ExportBundleList> {
	const response = await fetch(`${API_BASE}/privacy/exports`, { credentials: "include" })
	if (!response.ok) throw await parseError(response)
	return (await response.json()) as ExportBundleList
}

/** Lists bundles. Polls every three seconds while any is queued or building. */
export function useExportBundles(enabled: boolean) {
	return useQuery({
		queryKey: LIST_KEY,
		queryFn: listBundles,
		enabled,
		retry: false,
		refetchInterval: query => (query.state.data?.bundles.some(isInFlight) ? 3000 : false),
	})
}

export function useRequestExportBundle() {
	const queryClient = useQueryClient()
	return useMutation({
		mutationFn: async (input: CreateExportBundleRequest): Promise<ExportBundle> => {
			const response = await fetch(`${API_BASE}/privacy/exports`, {
				method: "POST",
				credentials: "include",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(input),
			})
			if (!response.ok) throw await parseError(response)
			return (await response.json()) as ExportBundle
		},
		onSuccess: () => {
			void queryClient.invalidateQueries({ queryKey: LIST_KEY })
		},
	})
}

/** How long a downloaded file's object URL stays valid. */
const OBJECT_URL_LIFETIME_MS = 30_000

/**
 * Downloads a ready bundle. The file is fetched with the session cookie, so a bundle
 * is never linked publicly. The object URL is revoked after a delay: revoking it straight
 * after the click cancels the download in some browsers.
 */
export async function downloadExportBundle(bundle: ExportBundle): Promise<void> {
	const response = await fetch(`${API_BASE}/privacy/exports/${bundle.id}/download`, {
		credentials: "include",
	})
	if (!response.ok) throw await parseError(response)
	const blob = await response.blob()
	const url = URL.createObjectURL(blob)
	const link = document.createElement("a")
	link.href = url
	link.download = `phlpost-export-${bundle.id}.tar.gz`
	document.body.appendChild(link)
	link.click()
	link.remove()
	window.setTimeout(() => URL.revokeObjectURL(url), OBJECT_URL_LIFETIME_MS)
}

/**
 * Download as a mutation. Any failure, including 410 (expired) and 409 (not ready),
 * refreshes the list, so a row whose file is gone stops offering a download.
 */
export function useDownloadExportBundle() {
	const queryClient = useQueryClient()
	return useMutation({
		mutationFn: (bundle: ExportBundle) => downloadExportBundle(bundle),
		onError: () => {
			void queryClient.invalidateQueries({ queryKey: LIST_KEY })
		},
	})
}
