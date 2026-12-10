"use client"

import { useState } from "react"

import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/core/components/ui/card"
import { Input } from "@/core/components/ui/input"

import {
	useApprovalOptions,
	useEvalBaselineQuery,
	useEvalRunDetail,
	useEvalRunsQuery,
	useExecuteEvalRunMutation,
	usePromoteBaselineMutation,
} from "../api/eval.hooks"

const languages = { en: "English", fil: "Filipino", ceb: "Cebuano", ilo: "Ilocano" }
const useCases = {
	"tracking": "Tracking",
	"rates": "Rates",
	"postal-id": "Postal ID",
	"service-info": "Service information",
}
const slices = [
	["overall", "Overall"],
	...Object.entries(languages),
	...Object.entries(useCases),
	...Object.entries(languages).flatMap(([language, languageLabel]) =>
		Object.entries(useCases).map(([useCase, useCaseLabel]) => [
			`${language}.${useCase}`,
			`${languageLabel} · ${useCaseLabel}`,
		])
	),
] as const
const metrics = ["grounded", "behaviorCorrect", "languageCorrect"] as const
const percent = (value: number | undefined) =>
	value === undefined ? "—" : `${Math.round(value * 1000) / 10}%`

export function AnswerQualityPanel({ localFixtures }: { localFixtures: boolean }) {
	const { data: runs } = useEvalRunsQuery()
	const execute = useExecuteEvalRunMutation()
	const [selected, setSelected] = useState<string | null>(null)
	const [failuresOnly, setFailuresOnly] = useState(false)
	const { data: baseline } = useEvalBaselineQuery("evl1")
	const { data: localBaseline } = useEvalBaselineQuery("evl1-local")
	const qualityRuns = runs?.filter(
		run => run.config.profile === "evl1" || run.config.profile === "evl1-local"
	)
	const runId = selected ?? qualityRuns?.[0]?.id ?? null
	const { data: detail, error } = useEvalRunDetail(runId)
	const filteredItems = detail?.perItem?.filter(
		item =>
			!failuresOnly ||
			item.quality?.error ||
			metrics.some(metric => item.quality?.[metric] !== true) ||
			Math.max(item.quality?.visibleOutputTokens ?? 201, item.quality?.providerOutputTokens ?? 0) >
				200
	)
	const download = () => {
		if (!detail) return
		const url = URL.createObjectURL(
			new Blob([JSON.stringify(detail, null, 2)], { type: "application/json" })
		)
		const anchor = document.createElement("a")
		anchor.href = url
		anchor.download = `evl1-${detail.id}.json`
		anchor.click()
		setTimeout(() => URL.revokeObjectURL(url), 1000)
	}

	return (
		<Card id="answer-quality" className="min-w-0 scroll-mt-16">
			<CardHeader>
				<CardTitle>Answer quality evaluation</CardTitle>
			</CardHeader>
			<CardContent className="grid min-w-0 gap-4">
				<p className="text-muted-foreground text-sm wrap-anywhere">
					{baseline ? (
						<>
							Accepted EVL-1 baseline <code>{baseline.runId}</code>
						</>
					) : (
						"No EVL-1 baseline has been accepted."
					)}
				</p>
				{localFixtures && (
					<p className="text-muted-foreground text-sm wrap-anywhere">
						Local fixture baseline {localBaseline?.runId ?? "—"}
					</p>
				)}
				<div className="flex flex-wrap gap-2">
					<Button
						disabled={execute.isPending}
						onClick={() =>
							execute.mutate({ profile: "evl1" }, { onSuccess: run => setSelected(run.id) })
						}
					>
						Run approved set
					</Button>
					{localFixtures && (
						<Button
							variant="outline"
							disabled={execute.isPending}
							onClick={() =>
								execute.mutate({ profile: "evl1-local" }, { onSuccess: run => setSelected(run.id) })
							}
						>
							Run local fixtures
						</Button>
					)}
				</div>
				{execute.error && (
					<p role="alert" className="text-destructive text-sm">
						{execute.error.message}
					</p>
				)}
				{Boolean(qualityRuns?.length) && (
					<label className="grid min-w-0 gap-2 text-sm font-medium">
						Answer quality run
						<select
							value={runId ?? ""}
							onChange={event => setSelected(event.target.value)}
							className="border-input bg-background w-full min-w-0 rounded-md border p-2 font-normal"
						>
							{qualityRuns?.map(run => (
								<option key={run.id} value={run.id}>
									{new Date(run.createdAt).toLocaleString()} · {run.status} ·{" "}
									{run.config.profile === "evl1-local" ? "local simulation" : "approved set"} ·{" "}
									{run.id.slice(0, 8)}
								</option>
							))}
						</select>
					</label>
				)}
				{error && (
					<p className="text-destructive text-sm" role="alert">
						{error.message}
					</p>
				)}
				{detail && (
					<>
						<div className="flex flex-wrap items-center gap-3">
							<p
								role="status"
								className="text-muted-foreground flex flex-wrap items-center gap-2 text-sm"
							>
								<Badge
									variant={detail.status === "failed" ? "destructive" : "secondary"}
									className="capitalize"
								>
									{detail.status}
								</Badge>
								{detail.config.profile === "evl1-local"
									? "Local simulated approvals"
									: "PHLPost approval references"}
							</p>
							<Button
								disabled={detail.status === "running"}
								size="sm"
								variant="outline"
								onClick={download}
							>
								Download report JSON
							</Button>
						</div>
						{detail.error && (
							<p role="alert" className="text-destructive text-sm">
								{detail.error}
							</p>
						)}
						{Array.isArray(detail.config.gateIssues) && detail.config.gateIssues.length > 0 && (
							<details>
								<summary className="cursor-pointer text-sm">
									Gate blockers ({detail.config.gateIssues.length})
								</summary>
								<ul className="list-disc pl-5 text-sm wrap-anywhere">
									{detail.config.gateIssues.map((issue, index) => (
										<li key={index}>{String(issue)}</li>
									))}
								</ul>
							</details>
						)}
						{detail.metrics && (
							<div
								className="focus-visible:ring-ring min-w-0 overflow-x-auto rounded-lg border focus-visible:ring-2"
								role="region"
								aria-label="Answer quality scores"
								tabIndex={0}
							>
								<table className="w-full text-left text-sm tabular-nums">
									<thead className="bg-muted/55">
										<tr>
											{[
												"Coverage",
												"Items",
												"Code-switched",
												"Failed",
												"Grounding",
												"Behavior",
												"Reply language",
											].map(label => (
												<th scope="col" className="px-3 py-2" key={label}>
													{label}
												</th>
											))}
										</tr>
									</thead>
									<tbody>
										{slices.map(([slice, label]) => (
											<tr className="border-t" key={slice}>
												<th scope="row" className="min-w-32 px-3 py-2 font-medium">
													{label}
												</th>
												<td className="p-2">{detail.metrics?.[`${slice}.count`] ?? 0}</td>
												<td className="p-2">{detail.metrics?.[`${slice}.codeSwitched`] ?? 0}</td>
												<td className="p-2">{detail.metrics?.[`${slice}.failed`] ?? "—"}</td>
												{metrics.map(metric => (
													<td key={metric} className="p-2">
														{percent(detail.metrics?.[`${slice}.${metric}`])}
													</td>
												))}
											</tr>
										))}
									</tbody>
								</table>
							</div>
						)}
						<label className="flex items-center gap-2 text-sm">
							<input
								type="checkbox"
								checked={failuresOnly}
								onChange={event => setFailuresOnly(event.target.checked)}
							/>{" "}
							Show failures only
						</label>
						{filteredItems?.map(
							item =>
								item.quality && (
									<details
										key={item.goldenItemId}
										className="min-w-0 rounded-lg border p-3 text-sm wrap-anywhere"
									>
										<summary className="cursor-pointer font-medium">
											{item.quality.expected.language} · {item.quality.expected.useCase} ·{" "}
											{item.question}
										</summary>
										<p className="mt-2 whitespace-pre-wrap">
											{item.answer ?? "No answer recorded"}
										</p>
										<p className="mt-2">
											Expected {item.quality.expected.expectedBehavior} · Actual{" "}
											{item.quality.actualBehavior ?? "unavailable"}
										</p>
										<p>
											Output tokens {item.quality.visibleOutputTokens ?? "unavailable"} · Provider
											completion {item.quality.providerOutputTokens ?? "unavailable"}
										</p>
										<p>{item.quality.error ?? item.quality.judgeReason}</p>
										<details className="mt-2">
											<summary className="text-primary cursor-pointer underline underline-offset-4">
												View scoring details
											</summary>
											<pre className="bg-muted mt-2 max-w-full overflow-x-auto rounded p-2 text-xs">
												{JSON.stringify(item.quality, null, 2)}
											</pre>
										</details>
									</details>
								)
						)}
					</>
				)}
			</CardContent>
		</Card>
	)
}

export function QualityApprovalPanel() {
	const { data, error } = useApprovalOptions()
	const promote = usePromoteBaselineMutation()
	const [id, setId] = useState("")
	const [note, setNote] = useState("")
	const runs = data?.filter(
		run =>
			run.status === "completed" &&
			Array.isArray(run.config.gateIssues) &&
			!run.config.gateIssues.length
	)
	return (
		<Card>
			<CardHeader>
				<CardTitle>Accept an evaluation baseline</CardTitle>
			</CardHeader>
			<CardContent className="grid gap-3">
				<label className="grid gap-1 text-sm">
					Eligible run
					<select
						value={id}
						onChange={event => setId(event.target.value)}
						className="border-input bg-background rounded-md border p-2"
					>
						<option value="">Choose a run</option>
						{runs?.map(run => (
							<option key={run.id} value={run.id}>
								{String(run.config.profile)} · {run.id}
							</option>
						))}
					</select>
				</label>
				<label className="grid gap-1 text-sm">
					Reason for accepting
					<Input value={note} maxLength={500} onChange={event => setNote(event.target.value)} />
				</label>
				<Button
					className="w-fit"
					disabled={!id || !note.trim() || promote.isPending}
					onClick={() => promote.mutate({ id, note })}
				>
					Accept baseline
				</Button>
				{(error || promote.error) && (
					<p role="alert" className="text-destructive text-sm">
						{error?.message ?? promote.error?.message}
					</p>
				)}
				{promote.data && (
					<p role="status" className="text-sm">
						Accepted run {promote.data.runId}
					</p>
				)}
			</CardContent>
		</Card>
	)
}
