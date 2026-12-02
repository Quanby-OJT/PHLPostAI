"use client"

import { useMemo, useState, type FormEvent } from "react"

import type { MonitoringAllowance, MonitoringLimit, MonitoringRequest } from "@repo/contracts"

import { PageHeader } from "@/core/components/page-header"
import { Button } from "@/core/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/core/components/ui/card"
import { Input } from "@/core/components/ui/input"
import {
	useMarkInaccurateMutation,
	useMonitoringReportQuery,
	useSaveMonitoringSettingsMutation,
} from "@/features/dashboard/api/monitoring.hooks"

function todayInManila() {
	const values = new Intl.DateTimeFormat("en-CA", {
		timeZone: "Asia/Manila",
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	}).formatToParts(new Date())
	return `${values.find(value => value.type === "year")?.value}-${values.find(value => value.type === "month")?.value}-${values.find(value => value.type === "day")?.value}`
}

function monthStartInManila() {
	return `${todayInManila().slice(0, 7)}-01`
}

function percent(value: number | null) {
	return value === null ? "—" : `${(value * 100).toFixed(1)}%`
}

function latency(value: number | null) {
	return value === null ? "—" : `${Math.round(value).toLocaleString()} ms`
}

function Metric({ label, value }: Readonly<{ label: string; value: string }>) {
	return (
		<Card>
			<CardHeader className="pb-2">
				<CardTitle className="text-muted-foreground text-sm font-normal">{label}</CardTitle>
			</CardHeader>
			<CardContent className="text-2xl font-semibold">{value}</CardContent>
		</Card>
	)
}

export function MonitoringView({
	canConfigure,
	canViewTranscripts,
	canCurateEvaluation,
}: Readonly<{
	canConfigure: boolean
	canViewTranscripts: boolean
	canCurateEvaluation: boolean
}>) {
	const today = todayInManila()
	const [filters, setFilters] = useState<MonitoringRequest>({
		from: monthStartInManila(),
		to: today,
	})
	const report = useMonitoringReportQuery(filters, true)
	const markMutation = useMarkInaccurateMutation()
	const saveMutation = useSaveMonitoringSettingsMutation()
	const [limitsDraft, setLimitsDraft] = useState<string | null>(null)
	const [allowanceDraft, setAllowanceDraft] = useState<string | null>(null)
	const [settingsMessage, setSettingsMessage] = useState<string | null>(null)
	const [notes, setNotes] = useState<Record<string, string>>({})
	const [message, setMessage] = useState<string | null>(null)

	const limitsText = limitsDraft ?? JSON.stringify(report.data?.limits ?? {}, null, 2)
	const allowanceText =
		allowanceDraft ??
		(() => {
			const requests: Record<string, number> = {}
			const tokens: Record<string, number> = {}
			for (const provider of report.data?.providers ?? []) {
				if (provider.requestAllowance !== null)
					requests[provider.provider] = provider.requestAllowance
				if (provider.tokenAllowance !== null) tokens[provider.provider] = provider.tokenAllowance
			}
			return JSON.stringify({ requests, tokens }, null, 2)
		})()

	const summary = report.data?.answers
	const usageRows = useMemo(() => report.data?.providers ?? [], [report.data?.providers])

	async function saveSettings(event: FormEvent<HTMLFormElement>) {
		event.preventDefault()
		setSettingsMessage(null)
		try {
			const limits = JSON.parse(limitsText) as MonitoringLimit
			const monthlyUsageAllowance = JSON.parse(allowanceText) as MonitoringAllowance
			await saveMutation.mutateAsync({ limits, monthlyUsageAllowance })
			setSettingsMessage("Monitoring limits and allowances saved.")
		} catch (error) {
			setSettingsMessage(
				error instanceof SyntaxError
					? "Enter valid JSON for both settings."
					: "Settings could not be saved. Check that values match the documented format."
			)
		}
	}

	async function markAnswer(messageId: string) {
		setMessage(null)
		try {
			await markMutation.mutateAsync({ messageId, note: notes[messageId] ?? "" })
			setMessage("Answer marked inaccurate and added to evaluation candidates.")
		} catch {
			setMessage(
				"Could not mark this answer. A note is required and an answer can only be marked once."
			)
		}
	}

	return (
		<section className="flex w-full max-w-6xl flex-col gap-6">
			<PageHeader
				title="AI Service Monitoring"
				description="Review answer quality, provider health, retrieval, and monthly usage. Usage flags are informational and never block customer requests."
			/>

			<Card>
				<CardHeader>
					<CardTitle>Monitoring period</CardTitle>
				</CardHeader>
				<CardContent className="flex flex-wrap items-end gap-4">
					<label className="grid gap-1 text-sm">
						From
						<Input
							type="date"
							value={filters.from}
							onChange={event => setFilters({ ...filters, from: event.target.value })}
						/>
					</label>
					<label className="grid gap-1 text-sm">
						To
						<Input
							type="date"
							value={filters.to}
							onChange={event => setFilters({ ...filters, to: event.target.value })}
						/>
					</label>
					<label className="grid gap-1 text-sm">
						Break down by
						<select
							className="bg-background h-9 rounded-md border px-3"
							value={filters.groupBy ?? ""}
							onChange={event =>
								setFilters({
									...filters,
									groupBy: event.target.value
										? (event.target.value as "language" | "category")
										: undefined,
								})
							}
						>
							<option value="">No breakdown</option>
							<option value="language">Language</option>
							<option value="category">Inquiry category</option>
						</select>
					</label>
				</CardContent>
			</Card>

			{report.isLoading ? <p role="status">Loading monitoring data…</p> : null}
			{report.isError ? (
				<p role="alert" className="text-destructive">
					Monitoring data could not be loaded. Check the date range and API response.
				</p>
			) : null}
			{report.data ? (
				<>
					<div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
						<Metric label="Confident answers" value={percent(summary?.confidentRate ?? null)} />
						<Metric label="Uncertain answers" value={percent(summary?.uncertainRate ?? null)} />
						<Metric label="Blocked answers" value={percent(summary?.blockedRate ?? null)} />
						<Metric label="Failed answers" value={percent(summary?.failedRate ?? null)} />
						<Metric
							label="Median response latency"
							value={latency(summary?.medianLatencyMs ?? null)}
						/>
						<Metric label="P95 response latency" value={latency(summary?.p95LatencyMs ?? null)} />
						<Metric label="Retrieval hit rate" value={percent(summary?.retrievalHitRate ?? null)} />
						<Metric label="Marked inaccurate" value={String(summary?.inaccurateCount ?? 0)} />
					</div>

					<Card>
						<CardHeader>
							<CardTitle>Model providers and monthly usage</CardTitle>
							<p className="text-muted-foreground text-sm">
								Current provider availability; usage is counted for the current Asia/Manila month.
							</p>
						</CardHeader>
						<CardContent className="overflow-x-auto">
							<table className="w-full text-left text-sm">
								<thead>
									<tr>
										<th className="p-2">Provider</th>
										<th className="p-2">Availability</th>
										<th className="p-2">Failovers</th>
										<th className="p-2">Requests</th>
										<th className="p-2">Tokens</th>
										<th className="p-2">Allowance flags</th>
									</tr>
								</thead>
								<tbody>
									{usageRows.map(row => {
										const reqFlag =
											row.requestUsageFlag === "limit"
												? "100% requests"
												: row.requestUsageFlag === "warning"
													? "80% requests"
													: null
										const tokenFlag =
											row.tokenUsageFlag === "limit"
												? "100% tokens"
												: row.tokenUsageFlag === "warning"
													? "80% tokens"
													: null
										return (
											<tr key={row.provider} className="border-t">
												<td className="p-2">{row.provider}</td>
												<td className="p-2">{row.available}</td>
												<td className="p-2">{row.failovers ?? "Unavailable"}</td>
												<td className="p-2">
													{row.requests.toLocaleString()} / {row.requestAllowance ?? "No limit"}
												</td>
												<td className="p-2">
													{row.tokens.toLocaleString()} / {row.tokenAllowance ?? "No limit"}
												</td>
												<td className="p-2">
													{[reqFlag, tokenFlag].filter(Boolean).join(", ") || "—"}
												</td>
											</tr>
										)
									})}
								</tbody>
							</table>
							<p className="text-muted-foreground mt-3 text-sm">
								Allowance flags are visibility only. They do not block customers or approve
								additional spend.
							</p>
							{report.data.traces.length ? (
								<ul className="mt-3 space-y-1 text-sm">
									{report.data.traces.slice(0, 20).map(trace => (
										<li key={trace.traceId}>
											<a className="underline" href={trace.url} target="_blank" rel="noreferrer">
												Open trace {trace.traceId}
											</a>
										</li>
									))}
								</ul>
							) : (
								<p className="text-muted-foreground mt-2 text-sm">
									{report.data.traceViewerUrl
										? "No trace IDs were recorded for this period."
										: "Configure TRACE_VIEWER_URL to link traces to the operations dashboard."}
								</p>
							)}
						</CardContent>
					</Card>

					{filters.groupBy ? (
						<Card>
							<CardHeader>
								<CardTitle>Rates by {filters.groupBy}</CardTitle>
							</CardHeader>
							<CardContent className="overflow-x-auto">
								<table className="w-full text-left text-sm">
									<thead>
										<tr>
											<th className="p-2">{filters.groupBy}</th>
											<th className="p-2">Confident</th>
											<th className="p-2">Uncertain</th>
											<th className="p-2">Blocked</th>
											<th className="p-2">Failed</th>
											<th className="p-2">P95 latency</th>
											<th className="p-2">Retrieval hit</th>
										</tr>
									</thead>
									<tbody>
										{report.data.breakdown.map(row => (
											<tr key={row.key} className="border-t">
												<td className="p-2">{row.key}</td>
												<td className="p-2">{percent(row.confidentRate)}</td>
												<td className="p-2">{percent(row.uncertainRate)}</td>
												<td className="p-2">{percent(row.blockedRate)}</td>
												<td className="p-2">{percent(row.failedRate)}</td>
												<td className="p-2">{latency(row.p95LatencyMs)}</td>
												<td className="p-2">{percent(row.retrievalHitRate)}</td>
											</tr>
										))}
									</tbody>
								</table>
							</CardContent>
						</Card>
					) : null}

					<Card>
						<CardHeader>
							<CardTitle>Needs attention</CardTitle>
						</CardHeader>
						<CardContent>
							{report.data.needsAttention.length ? (
								<ul className="space-y-3">
									{report.data.needsAttention.map(item => (
										<li key={item.metric} className="rounded-md border p-3">
											<strong>{item.metric}</strong>:{" "}
											{item.actual.toLocaleString(undefined, { maximumFractionDigits: 3 })} crossed{" "}
											{item.comparison === "min" ? "below" : "above"} the configured limit of{" "}
											{item.limit}.{" "}
											{item.conversationIds.length ? (
												<span>
													Examples:{" "}
													{item.conversationIds.map((id, index) => (
														<span key={id}>
															{index ? ", " : ""}
															{canViewTranscripts ? (
																<a
																	className="underline"
																	href={`/transcripts?reference=${encodeURIComponent(id)}`}
																>
																	{id.slice(0, 8)}…
																</a>
															) : (
																<code>{id.slice(0, 8)}…</code>
															)}
														</span>
													))}
												</span>
											) : null}
										</li>
									))}
								</ul>
							) : (
								<p className="text-muted-foreground text-sm">
									No configured limit was crossed for this period.
								</p>
							)}
						</CardContent>
					</Card>

					<Card>
						<CardHeader>
							<CardTitle>Review answers and evaluation candidates</CardTitle>
							<p className="text-muted-foreground text-sm">
								Conversation text remains in the transcript view, which separately requires
								conversations.transcripts.view.
							</p>
						</CardHeader>
						<CardContent className="space-y-5">
							{message ? (
								<p role="status" className="text-sm">
									{message}
								</p>
							) : null}
							<div className="space-y-3">
								{report.data.answersForReview.map(answer => (
									<div key={answer.messageId} className="rounded-md border p-3">
										<p className="text-sm">
											{answer.answerKind ?? "Unknown"} answer · {answer.category ?? "uncategorized"}{" "}
											· {answer.language ?? "language unknown"} · confidence{" "}
											{percent(answer.confidence)}
										</p>
										<p className="text-muted-foreground mt-1 text-xs">
											Message {answer.messageId} · Conversation {answer.conversationId}
										</p>
										<div className="mt-2 flex flex-wrap items-center gap-2">
											{canViewTranscripts ? (
												<a
													className="text-sm underline"
													href={`/transcripts?reference=${encodeURIComponent(answer.conversationId)}`}
												>
													Open Conversation
												</a>
											) : null}
											{canCurateEvaluation ? (
												<a className="text-sm underline" href="/eval">
													Open evaluation set
												</a>
											) : null}
											<Input
												aria-label={`Note for ${answer.messageId}`}
												placeholder="Why is this answer inaccurate?"
												value={notes[answer.messageId] ?? ""}
												onChange={event =>
													setNotes({ ...notes, [answer.messageId]: event.target.value })
												}
												className="max-w-md"
											/>
											<Button
												type="button"
												disabled={!notes[answer.messageId]?.trim() || markMutation.isPending}
												onClick={() => void markAnswer(answer.messageId)}
											>
												Mark inaccurate
											</Button>
										</div>
									</div>
								))}
							</div>
							{report.data.inaccurateCandidates.length ? (
								<div>
									<h3 className="mb-2 font-medium">
										Inaccurate answers offered as evaluation candidates
									</h3>
									<ul className="space-y-2">
										{report.data.inaccurateCandidates.map(candidate => (
											<li key={candidate.messageId} className="rounded border p-3 text-sm">
												{canViewTranscripts ? (
													<a
														className="underline"
														href={`/transcripts?reference=${encodeURIComponent(candidate.conversationId)}`}
													>
														Conversation {candidate.conversationId}
													</a>
												) : (
													`Conversation ${candidate.conversationId}`
												)}{" "}
												· {candidate.category ?? "uncategorized"} · {candidate.note ?? "No note"}
												{canCurateEvaluation ? (
													<>
														{" "}
														·{" "}
														<a className="underline" href="/eval">
															Open evaluation set
														</a>
													</>
												) : null}
											</li>
										))}
									</ul>
								</div>
							) : null}
						</CardContent>
					</Card>

					{canConfigure ? (
						<Card>
							<CardHeader>
								<CardTitle>Monitoring limits and monthly allowances</CardTitle>
								<p className="text-muted-foreground text-sm">
									Use JSON with provider names as keys. Example:{" "}
									{`{"requests":{"openai":1000},"tokens":{"openai":500000}}`}.
								</p>
							</CardHeader>
							<CardContent>
								<form onSubmit={event => void saveSettings(event)} className="grid gap-3">
									<label className="grid gap-1 text-sm">
										Limits JSON
										<textarea
											className="bg-background min-h-32 rounded-md border p-3 font-mono text-xs"
											value={limitsText}
											onChange={event => setLimitsDraft(event.target.value)}
										/>
									</label>
									<label className="grid gap-1 text-sm">
										Monthly allowance JSON
										<textarea
											className="bg-background min-h-28 rounded-md border p-3 font-mono text-xs"
											value={allowanceText}
											onChange={event => setAllowanceDraft(event.target.value)}
										/>
									</label>
									<Button type="submit" disabled={saveMutation.isPending}>
										Save monitoring settings
									</Button>
									{settingsMessage ? (
										<p role="status" className="text-sm">
											{settingsMessage}
										</p>
									) : null}
								</form>
							</CardContent>
						</Card>
					) : null}
				</>
			) : null}
		</section>
	)
}
