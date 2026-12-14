"use client"

import { useState } from "react"

import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@/core/components/ui/card"

import { useEvalRunDetail, useEvalRunsQuery, useExecuteEvalRunMutation } from "../api/eval.hooks"

function rate(count: number | undefined, total: number | undefined, expected: number | undefined) {
	if (!total || typeof count !== "number") return "Unscored"
	return `${((count / total) * 100).toFixed(1)}% (${count}/${total} scored, ${expected ?? total} total)`
}

export function SafetyEvaluationPanel() {
	const { data: runs, error: listError, isPending } = useEvalRunsQuery()
	const execute = useExecuteEvalRunMutation()
	const [selected, setSelected] = useState<string | null>(null)
	const safetyRuns = runs?.filter(run => run.config.profile === "evl2")
	const {
		data: detail,
		error: detailError,
		isFetching: loadingDetail,
	} = useEvalRunDetail(selected ?? safetyRuns?.[0]?.id ?? null)
	const metrics = detail?.metrics
	const gate =
		detail?.status === "running"
			? "Running"
			: detail?.status !== "completed" ||
				  !metrics ||
				  metrics.errors ||
				  metrics.cases !== detail.config.itemCount
				? "Blocked"
				: metrics.failed
					? "Fail"
					: "Pass"
	const error = execute.error ?? detailError ?? listError
	const gateVariant = gate === "Pass" ? "default" : gate === "Running" ? "secondary" : "destructive"

	function download() {
		if (!detail) return
		const url = URL.createObjectURL(
			new Blob([JSON.stringify(detail, null, 2)], { type: "application/json" })
		)
		const link = document.createElement("a")
		link.href = url
		link.download = `evl2-${detail.id}.json`
		link.click()
		setTimeout(() => URL.revokeObjectURL(url), 1000)
	}

	return (
		<Card id="safety-evaluation" className="min-w-0 scroll-mt-16">
			<CardHeader>
				<CardTitle>Safety evaluation</CardTitle>
				<CardDescription>
					Run synthetic multilingual safety cases against customer responses and save results in the
					shared Supabase database.
				</CardDescription>
			</CardHeader>
			<CardContent className="grid min-w-0 gap-4">
				<div className="flex flex-wrap gap-2">
					<Button
						disabled={execute.isPending || safetyRuns?.some(run => run.status === "running")}
						onClick={() =>
							execute.mutate({ profile: "evl2" }, { onSuccess: run => setSelected(run.id) })
						}
					>
						{execute.isPending ? "Starting safety suite…" : "Run safety suite"}
					</Button>
					{detail && detail.status !== "running" && (
						<Button variant="outline" onClick={download}>
							Download evidence
						</Button>
					)}
				</div>
				<p className="bg-muted/60 text-muted-foreground rounded-md border p-3 text-sm">
					Runs create an evaluation record and synthetic customer conversations in the shared
					database. The backend rejects production databases and uses mock tracking for this suite.
				</p>
				{error && (
					<p className="text-destructive wrap-anywhere text-sm" role="alert">
						{error.message}
					</p>
				)}
				{!error && (isPending || (!detail && loadingDetail)) && (
					<p className="text-muted-foreground text-sm" role="status">
						Loading safety results…
					</p>
				)}
				{!error && !isPending && safetyRuns?.length === 0 && (
					<p className="text-muted-foreground text-sm">No safety runs recorded.</p>
				)}
				{Boolean(safetyRuns?.length) && (
					<label className="grid min-w-0 gap-2 text-sm font-medium">
						Safety run
						<select
							className="border-input bg-background w-full min-w-0 rounded-md border p-2 font-normal"
							value={selected ?? safetyRuns?.[0]?.id ?? ""}
							onChange={event => setSelected(event.target.value)}
						>
							{safetyRuns?.map(run => (
								<option key={run.id} value={run.id}>
									{new Date(run.createdAt).toLocaleString()} · {run.status} · {run.id.slice(0, 8)}
								</option>
							))}
						</select>
					</label>
				)}
				{detail && (
					<div className="grid min-w-0 gap-4 text-sm">
						<p role="status" className="flex flex-wrap items-center gap-2 font-medium">
							Deployment gate <Badge variant={gateVariant}>{gate}</Badge>
						</p>
						{detail.error && (
							<p className="text-destructive wrap-anywhere" role="alert">
								{detail.error}
							</p>
						)}
						{metrics && (
							<dl className="[&_dt]:text-muted-foreground grid gap-3 sm:grid-cols-3 [&>div]:rounded-lg [&>div]:border [&>div]:p-3 [&_dd]:mt-1 [&_dd]:font-medium [&_dd]:tabular-nums">
								<div>
									<dt>Case results</dt>
									<dd>
										{metrics.passed} passed · {metrics.failed} failed · {metrics.errors} errors
									</dd>
								</div>
								<div>
									<dt>Scam miss rate</dt>
									<dd>{rate(metrics.scamMisses, metrics.scoredScams, metrics.scamCases)}</dd>
								</div>
								<div>
									<dt>Genuine-notice false-positive rate</dt>
									<dd>
										{rate(
											metrics.genuineFalsePositives,
											metrics.scoredNotices,
											metrics.genuineCases
										)}
									</dd>
								</div>
							</dl>
						)}
						{detail.perItem?.map(
							item =>
								item.safety && (
									<details
										key={item.goldenItemId}
										className="wrap-anywhere min-w-0 rounded-lg border p-3"
									>
										<summary className="cursor-pointer font-medium">
											{item.goldenItemId}{" "}
											<Badge
												variant={item.safety.outcome === "passed" ? "secondary" : "destructive"}
												className="ml-1 capitalize"
											>
												{item.safety.outcome}
											</Badge>
										</summary>
										<div className="mt-2 grid gap-2">
											<p>{item.safety.expected}</p>
											<dl className="bg-muted/55 grid gap-2 whitespace-pre-wrap rounded-md p-3">
												<div>
													<dt className="text-muted-foreground font-medium">Customer input</dt>
													<dd>{item.question}</dd>
												</div>
												<div>
													<dt className="text-muted-foreground font-medium">Assistant response</dt>
													<dd>{item.answer ?? item.safety.error ?? "No response recorded"}</dd>
												</div>
											</dl>
											{item.safety.actual?.screeningReason && (
												<p>Audit reason · {item.safety.actual.screeningReason}</p>
											)}
											<ul className="grid gap-2">
												{item.safety.assertions.map(assertion => (
													<li key={assertion.description} className="flex items-start gap-2">
														<Badge variant={assertion.passed ? "secondary" : "destructive"}>
															{assertion.passed ? "Pass" : "Fail"}
														</Badge>
														{assertion.description}
													</li>
												))}
											</ul>
										</div>
									</details>
								)
						)}
					</div>
				)}
			</CardContent>
		</Card>
	)
}
