"use client"

import { useMemo, useState } from "react"

import { findSummaryNumberReferences, type ManagementSummary } from "@repo/contracts"

import { ApiError } from "@/core/lib/api-error"
import {
	useApproveManagementSummaryMutation,
	useDiscardManagementSummaryMutation,
	useExportManagementSummaryMutation,
	useGenerateManagementSummaryMutation,
	useManagementSummariesQuery,
} from "@/features/dashboard/api/analytics.hooks"
import { canAccess, type AccessProfile } from "@/features/dashboard/lib/access"

export function ManagementSummariesPanel({
	access,
	period,
}: {
	access: AccessProfile
	period: { startDate: string; endDate: string }
}) {
	const canGenerate = canAccess(access, { requiredPermission: "analytics.summaries.generate" })
	const canApprove = canAccess(access, { requiredPermission: "analytics.summaries.approve" })
	const enabled = canGenerate || canApprove
	const query = useManagementSummariesQuery(enabled)
	const generate = useGenerateManagementSummaryMutation()
	const approve = useApproveManagementSummaryMutation()
	const discard = useDiscardManagementSummaryMutation()
	const exportSummary = useExportManagementSummaryMutation()
	const [selectedId, setSelectedId] = useState<string>()
	const selected = query.data?.find(item => item.id === selectedId) ?? query.data?.[0]
	const [edited, setEdited] = useState<string>()
	const text = edited ?? selected?.draft ?? ""
	const references = useMemo(
		() => (selected ? findSummaryNumberReferences(text, selected.figures) : []),
		[selected, text]
	)
	if (!enabled) return null
	const download = async (summary: ManagementSummary) => {
		const file = await exportSummary.mutateAsync(summary.id)
		const binary = atob(file.contentBase64)
		const bytes = Uint8Array.from(binary, character => character.charCodeAt(0))
		const url = URL.createObjectURL(new Blob([bytes], { type: file.contentType }))
		const link = document.createElement("a")
		link.href = url
		link.download = file.filename
		link.click()
		URL.revokeObjectURL(url)
	}
	const renderCheckedDraft = () => {
		let offset = 0
		const parts = references.map(reference => {
			const preceding = text.slice(offset, reference.start)
			offset = reference.end
			return (
				<span key={`${reference.start}-${reference.end}`}>
					{preceding}
					<mark
						className={
							reference.matchedFigurePaths.length
								? "bg-emerald-200 text-emerald-950"
								: "bg-red-200 text-red-950"
						}
						title={
							reference.matchedFigurePaths.length
								? reference.matchedFigurePaths.join(", ")
								: "No matching supplied figure"
						}
					>
						{reference.text}
					</mark>
					{reference.matchedFigures.length > 0 && (
						<small className="text-muted-foreground ml-1">
							({reference.matchedFigures.map(item => `${item.path} = ${item.value}`).join("; ")})
						</small>
					)}
				</span>
			)
		})
		return (
			<>
				{parts}
				{text.slice(offset)}
			</>
		)
	}
	return (
		<section
			aria-labelledby="management-summary-title"
			className="border-border space-y-4 rounded-lg border p-4"
		>
			<div>
				<h3 id="management-summary-title" className="text-lg font-semibold">
					Management summary
				</h3>
				<p className="text-muted-foreground text-sm">
					Drafts use period aggregates only. Review every highlighted figure before approval.
				</p>
			</div>
			{canGenerate && (
				<button
					type="button"
					className="bg-primary text-primary-foreground rounded px-3 py-2 text-sm"
					disabled={generate.isPending}
					onClick={() =>
						generate.mutate(period, {
							onSuccess: value => {
								setSelectedId(value.id)
								setEdited(undefined)
							},
						})
					}
				>
					{generate.isPending ? "Generating…" : "Generate draft"}
				</button>
			)}
			{generate.isError && (
				<p role="alert" className="text-destructive text-sm">
					{generate.error instanceof ApiError && generate.error.status === 404
						? generate.error.message
						: "Could not generate the management summary. Please try again."}
				</p>
			)}
			{(query.data?.length ?? 0) > 0 && (
				<label className="grid max-w-xl gap-1 text-sm">
					<span>Summary draft</span>
					<select
						className="bg-background border-input rounded border p-2"
						value={selected?.id ?? ""}
						onChange={event => {
							setSelectedId(event.target.value)
							setEdited(undefined)
						}}
					>
						{query.data?.map(item => (
							<option key={item.id} value={item.id}>
								{item.period.startDate} – {item.period.endDate} ({item.status})
							</option>
						))}
					</select>
				</label>
			)}
			{selected && (
				<div className="space-y-3">
					<p className="text-sm">
						Period: {selected.period.startDate} – {selected.period.endDate} · Status:{" "}
						{selected.status}
					</p>
					{selected.status === "draft" && canApprove ? (
						<>
							<textarea
								className="bg-background border-input min-h-36 w-full rounded border p-3 text-sm"
								aria-label="Edit management summary"
								value={text}
								onChange={event => setEdited(event.target.value)}
							/>
							<p
								className="bg-muted rounded p-3 text-sm whitespace-pre-wrap"
								aria-label="Number checked preview"
							>
								{renderCheckedDraft()}
							</p>
						</>
					) : (
						<p className="bg-muted rounded p-3 text-sm whitespace-pre-wrap">
							{renderCheckedDraft()}
						</p>
					)}
					<div aria-live="polite" className="text-xs">
						{references.filter(item => !item.matchedFigurePaths.length).length ? (
							<span className="text-red-700">Some numbers do not match the supplied figures.</span>
						) : (
							<span className="text-emerald-700">All numbers match supplied figures.</span>
						)}
					</div>
					{selected.status === "approved" && (
						<p className="text-sm">
							AI-drafted, reviewed by {selected.approvedByName ?? "staff reviewer"}.
						</p>
					)}
					{selected.status === "draft" && canApprove && (
						<div className="flex flex-wrap gap-2">
							<button
								type="button"
								className="bg-primary text-primary-foreground rounded px-3 py-2 text-sm"
								disabled={approve.isPending}
								onClick={() =>
									approve.mutate(
										{ id: selected.id, draft: text },
										{ onSuccess: () => setEdited(undefined) }
									)
								}
							>
								Approve
							</button>
							<button
								type="button"
								className="border-input rounded border px-3 py-2 text-sm"
								onClick={() => discard.mutate(selected.id)}
							>
								Discard
							</button>
						</div>
					)}
					{selected.status === "approved" && canApprove && (
						<button
							type="button"
							className="border-input rounded border px-3 py-2 text-sm"
							disabled={exportSummary.isPending}
							onClick={() => void download(selected)}
						>
							Download approved summary
						</button>
					)}
				</div>
			)}
			{query.isError && (
				<p role="alert" className="text-destructive text-sm">
					Could not load management summaries.
				</p>
			)}
		</section>
	)
}
