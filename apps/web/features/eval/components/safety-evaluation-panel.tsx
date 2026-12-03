"use client"

import { useState } from "react"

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

export function SafetyEvaluationPanel({ isolated }: { isolated: boolean }) {
	const { data: runs, error: listError } = useEvalRunsQuery()
	const execute = useExecuteEvalRunMutation()
	const [selected, setSelected] = useState<string | null>(null)
	const safetyRuns = runs?.filter(run => run.config.profile === "evl2")
	const { data: detail, error: detailError } = useEvalRunDetail(
		selected ?? safetyRuns?.[0]?.id ?? null
	)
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
		<Card>
			<CardHeader>
				<CardTitle>Safety evaluation</CardTitle>
				<CardDescription>
					Run the multilingual safety suite and review customer responses and assertions.
				</CardDescription>
			</CardHeader>
			<CardContent className="grid gap-4">
				<div className="flex flex-wrap gap-2">
					<Button
						disabled={
							!isolated || execute.isPending || safetyRuns?.some(run => run.status === "running")
						}
						onClick={() =>
							execute.mutate({ profile: "evl2" }, { onSuccess: run => setSelected(run.id) })
						}
					>
						Run safety suite
					</Button>
					{detail && detail.status !== "running" && (
						<Button variant="outline" onClick={download}>
							Download evidence
						</Button>
					)}
				</div>
				{!isolated && (
					<p className="text-muted-foreground text-sm">
						Safety runs are available in the isolated evaluation environment.
					</p>
				)}
				{error && (
					<p className="text-destructive text-sm" role="alert">
						{error.message}
					</p>
				)}
				{Boolean(safetyRuns?.length) && (
					<label className="grid gap-2 text-sm">
						Safety run
						<select
							className="border-input bg-background rounded-md border p-2"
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
					<div className="grid gap-3 text-sm">
						<p role="status" className="font-medium">
							Deployment gate · {gate}
						</p>
						{detail.error && <p role="alert">{detail.error}</p>}
						{metrics && (
							<dl className="grid gap-2 sm:grid-cols-3">
								<div>
									<dt>Cases</dt>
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
									<details key={item.goldenItemId} className="rounded-md border p-3">
										<summary className="cursor-pointer font-medium">
											{item.goldenItemId} · {item.safety.outcome}
										</summary>
										<div className="mt-2 grid gap-2">
											<p>{item.safety.expected}</p>
											<p className="text-muted-foreground whitespace-pre-wrap break-words">
												{item.question}
											</p>
											<p className="whitespace-pre-wrap break-words">
												{item.answer ?? item.safety.error}
											</p>
											{item.safety.actual?.screeningReason && (
												<p>Audit reason · {item.safety.actual.screeningReason}</p>
											)}
											<ul className="grid gap-1">
												{item.safety.assertions.map(assertion => (
													<li key={assertion.description}>
														{assertion.passed ? "Pass" : "Fail"} · {assertion.description}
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
