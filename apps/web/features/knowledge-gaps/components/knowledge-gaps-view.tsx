"use client"

import { FolderLibraryIcon } from "@hugeicons/core-free-icons"
import Link from "next/link"
import { useState } from "react"

import { PageHeader } from "@/core/components/page-header"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import { Card, CardContent } from "@/core/components/ui/card"
import {
	useDraftFromGapMutation,
	useKnowledgeGapsQuery,
	useRebuildKnowledgeGapsMutation,
	type KnowledgeGapUi,
} from "@/features/knowledge-gaps/api/knowledge-gaps.hooks"

const STATUS_LABELS: Record<KnowledgeGapUi["status"], string> = {
	open: "Open",
	in_progress: "In progress",
	resolved: "Resolved",
}

const LANGUAGE_LABELS: Record<string, string> = {
	en: "English",
	fil: "Filipino",
	ceb: "Cebuano",
	ilo: "Ilocano",
	unsupported: "Other language",
}

/** Knowledge gaps (KB-3): unanswered questions grouped by similar wording. */
export function KnowledgeGapsView({ canDraft }: { canDraft: boolean }) {
	const query = useKnowledgeGapsQuery()
	const rebuild = useRebuildKnowledgeGapsMutation()
	const [message, setMessage] = useState<string | null>(null)
	const [error, setError] = useState<string | null>(null)
	const gaps = query.data

	async function handleRebuild() {
		setError(null)
		setMessage(null)
		try {
			const result = await rebuild.mutateAsync()
			setMessage(
				`Grouped ${result.questions} unanswered question${result.questions === 1 ? "" : "s"} into ${result.groups} open group${result.groups === 1 ? "" : "s"}.`
			)
		} catch (caught) {
			setError(caught instanceof Error ? caught.message : "Something went wrong")
		}
	}

	return (
		<section className="flex w-full max-w-5xl flex-col gap-6 p-4 md:p-6">
			<PageHeader
				icon={FolderLibraryIcon}
				title="Knowledge gaps"
				description="Questions the assistant could not answer in the last 30 days, grouped by similar wording. Personal details are already masked. Groups refresh every hour."
			/>
			<div className="flex flex-wrap items-center gap-3">
				<Button onClick={handleRebuild} disabled={rebuild.isPending} variant="outline">
					{rebuild.isPending ? "Regrouping..." : "Regroup now"}
				</Button>
				{message ? (
					<p className="text-sm" role="status">
						{message}
					</p>
				) : null}
			</div>
			{error ? (
				<p className="text-destructive text-sm" role="alert">
					{error}
				</p>
			) : null}
			{query.isPending ? <p className="text-muted-foreground text-sm">Loading...</p> : null}
			{query.isError ? (
				<p className="text-destructive text-sm" role="alert">
					{query.error.message}
				</p>
			) : null}
			{gaps && gaps.length === 0 ? (
				<p className="text-muted-foreground text-sm">
					No unanswered questions yet. Use Regroup now after customers have asked some.
				</p>
			) : null}
			{gaps && gaps.length > 0 ? (
				<ul aria-label="Knowledge gaps" className="grid gap-3">
					{gaps.map(gap => (
						<li key={gap.id}>
							<GapCard gap={gap} canDraft={canDraft} />
						</li>
					))}
				</ul>
			) : null}
		</section>
	)
}

function GapCard({ gap, canDraft }: { gap: KnowledgeGapUi; canDraft: boolean }) {
	const draft = useDraftFromGapMutation()
	const [error, setError] = useState<string | null>(null)

	async function handleDraft() {
		setError(null)
		try {
			await draft.mutateAsync(gap.id)
		} catch (caught) {
			setError(caught instanceof Error ? caught.message : "Something went wrong")
		}
	}

	return (
		<Card>
			<CardContent className="flex flex-col gap-3">
				<div className="flex flex-wrap items-center gap-2">
					<span className="font-medium">{gap.label}</span>
					<Badge variant={gap.status === "open" ? "secondary" : "outline"}>
						{STATUS_LABELS[gap.status]}
					</Badge>
				</div>
				<p className="text-muted-foreground text-sm">
					{gap.questionCount} question{gap.questionCount === 1 ? "" : "s"} · Category{" "}
					<span className="font-mono">{gap.category}</span> ·{" "}
					{LANGUAGE_LABELS[gap.language] ?? gap.language}
				</p>
				<ul aria-label="Example questions" className="list-disc pl-5 text-sm">
					{gap.examplesMasked.map(example => (
						<li key={example}>{example}</li>
					))}
				</ul>
				{error ? (
					<p className="text-destructive text-sm" role="alert">
						{error}
					</p>
				) : null}
				<div className="flex flex-wrap items-center gap-3">
					{gap.status === "open" && canDraft ? (
						<Button onClick={handleDraft} disabled={draft.isPending}>
							{draft.isPending ? "Creating draft..." : "Draft article"}
						</Button>
					) : null}
					{gap.draftArticleId ? (
						<Link href="/knowledge" className="text-sm underline">
							Open the draft in Knowledge base
						</Link>
					) : null}
				</div>
			</CardContent>
		</Card>
	)
}
