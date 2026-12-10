"use client"

import { useState, type FormEvent } from "react"
import Link from "next/link"

import { ScamFindingSchema, type ScamFinding, type ScamReportStatus } from "@repo/contracts"

import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/core/components/ui/table"
import { Textarea } from "@/core/components/ui/textarea"
import { useCreateScamPattern } from "@/features/scam-patterns/api/scam-patterns.hooks"
import { ScamRiskBadge } from "@/features/scam/components/scam-risk-badge"

import {
	useChangeScamReport,
	useScamReportDetail,
	useScamReportQueue,
} from "../api/scam-reports.hooks"

const statusText: Record<ScamReportStatus, string> = {
	reported: "Reported",
	under_review: "Under review",
	confirmed_scam: "Confirmed scam",
	legitimate: "Legitimate",
	inconclusive: "Inconclusive",
	closed: "Closed",
}
const panel = "bg-card min-w-0 space-y-3 rounded-xl border p-4 text-sm sm:p-5"
const linkClass =
	"text-primary font-medium underline decoration-current/40 underline-offset-4 hover:decoration-current focus-visible:outline-2 focus-visible:outline-offset-2"

export function ScamReportQueue() {
	const [page, setPage] = useState(1)
	const query = useScamReportQueue(page)

	return (
		<section className="min-w-0 space-y-5">
			<h1 className="text-2xl font-semibold tracking-tight">Scam Reports</h1>
			{query.isPending && (
				<p className="text-muted-foreground text-sm" role="status">
					Loading scam reports…
				</p>
			)}
			{query.error && (
				<p className="text-destructive text-sm wrap-anywhere" role="alert">
					{query.error.message}
				</p>
			)}
			{query.data?.reports.length === 0 && <p className={panel}>No scam reports on this page.</p>}
			{query.data && query.data.reports.length > 0 && (
				<div className="bg-card min-w-0 overflow-hidden rounded-xl border">
					<Table aria-label="Scam reports queue">
						<TableHeader className="bg-muted/55">
							<TableRow>
								<TableHead>Reference</TableHead>
								<TableHead>Status</TableHead>
								<TableHead>Assessed risk</TableHead>
								<TableHead>Reported</TableHead>
							</TableRow>
						</TableHeader>
						<TableBody>
							{query.data.reports.map(report => (
								<TableRow key={report.id}>
									<TableCell className="max-w-72 wrap-anywhere whitespace-normal">
										<Link
											className={linkClass}
											href={`/scam-reports/${report.id}`}
											aria-label={`View report ${report.id}`}
										>
											View report
										</Link>
										<p className="text-muted-foreground mt-1 font-mono text-xs">{report.id}</p>
									</TableCell>
									<TableCell>
										<Badge variant="secondary">{statusText[report.status]}</Badge>
									</TableCell>
									<TableCell>
										<ScamRiskBadge level={report.riskLevel} />
									</TableCell>
									<TableCell>
										<time dateTime={report.createdAt}>
											{new Date(report.createdAt).toLocaleString()}
										</time>
									</TableCell>
								</TableRow>
							))}
						</TableBody>
					</Table>
				</div>
			)}
			{(page > 1 || query.data?.hasNextPage) && (
				<nav aria-label="Report queue pages" className="flex flex-wrap items-center gap-3 text-sm">
					<Button variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>
						Previous
					</Button>
					<span>Page {page}</span>
					<Button
						variant="outline"
						disabled={!query.data?.hasNextPage}
						onClick={() => setPage(page + 1)}
					>
						Next
					</Button>
				</nav>
			)}
		</section>
	)
}

export function ScamReportDetailView({ id, canValidate }: { id: string; canValidate: boolean }) {
	const query = useScamReportDetail(id)
	const change = useChangeScamReport()
	const createPattern = useCreateScamPattern()
	const [finding, setFinding] = useState<ScamFinding | "">("")
	const [notes, setNotes] = useState("")
	const report = query.data
	const savedPatternId = report?.savedPatternId ?? createPattern.data?.id

	function recordFinding(event: FormEvent<HTMLFormElement>) {
		event.preventDefault()
		if (!finding || !notes.trim() || change.isPending) return
		change.mutate({ id, action: "record_finding", finding, notes: notes.trim() })
	}

	return (
		<div className="min-w-0 space-y-4">
			<Link href="/scam-reports" className={linkClass}>
				Back to Scam Reports
			</Link>
			<h1 className="text-2xl font-semibold tracking-tight">Scam Report</h1>
			{query.isPending && <p role="status">Loading scam report…</p>}
			{query.error && <p role="alert">{query.error.message}</p>}
			{report && (
				<>
					<dl className={`${panel} grid gap-3 space-y-0 sm:grid-cols-[minmax(0,1fr)_auto]`}>
						<div className="min-w-0">
							<dt className="text-muted-foreground">Reference</dt>
							<dd className="mt-1 font-mono font-medium wrap-anywhere">{report.id}</dd>
						</div>
						<div>
							<dt className="text-muted-foreground">Status</dt>
							<dd className="mt-1">
								<Badge variant="secondary">{statusText[report.status]}</Badge>
							</dd>
						</div>
					</dl>
					<section className={panel} aria-labelledby="scam-report-evidence">
						<h2 id="scam-report-evidence" className="text-base font-semibold">
							Masked submission
						</h2>
						<p className="bg-muted/55 rounded-md p-3 wrap-anywhere whitespace-pre-wrap">
							{report.contentMasked}
						</p>
						<h3 className="font-medium">Extracted links</h3>
						{report.extractedUrls.length ? (
							<ul className="bg-muted/55 list-inside list-disc space-y-1 rounded-md p-3 wrap-anywhere">
								{report.extractedUrls.map((url, index) => (
									<li key={index}>
										<code>{url}</code>
									</li>
								))}
							</ul>
						) : (
							<p>No links extracted.</p>
						)}
					</section>
					<section className={panel}>
						<h2 className="text-base font-semibold">Original assessment</h2>
						<p className="text-muted-foreground">The assessment is advisory.</p>
						<dl className="flex flex-wrap gap-x-8 gap-y-3">
							<div>
								<dt className="text-muted-foreground">Risk level</dt>
								<dd className="mt-1">
									<ScamRiskBadge level={report.riskLevel} />
								</dd>
							</div>
							<div>
								<dt className="text-muted-foreground">Confidence</dt>
								<dd className="mt-1 font-medium tabular-nums">
									{report.confidence.toLocaleString(undefined, {
										style: "percent",
										maximumFractionDigits: 1,
									})}
								</dd>
							</div>
						</dl>
						{canValidate && report.matchedPatternId && (
							<Link className={linkClass} href={`/scam-patterns?id=${report.matchedPatternId}`}>
								View matched scam pattern
							</Link>
						)}
						<h3 className="font-medium">Detected indicators</h3>
						{report.indicators.length ? (
							<ul className="list-disc pl-5">
								{report.indicators.map(indicator => (
									<li key={indicator}>{indicator.replaceAll("_", " ")}</li>
								))}
							</ul>
						) : (
							<p>No indicators detected.</p>
						)}
					</section>
					<section className={panel}>
						<h2 className="text-base font-semibold">Review</h2>
						{report.reviewerId && (
							<p>
								Reviewer ID <span className="break-all">{report.reviewerId}</span>
							</p>
						)}
						{report.finding && (
							<p>
								Finding <strong>{statusText[report.finding]}</strong>
							</p>
						)}
						{report.notes && <p className="wrap-anywhere whitespace-pre-wrap">{report.notes}</p>}
						{!canValidate && <p className="text-muted-foreground">You have read-only access.</p>}
						{canValidate && report.status === "reported" && (
							<Button
								disabled={change.isPending}
								onClick={() => change.mutate({ id, action: "start_review" })}
							>
								Start review
							</Button>
						)}
						{canValidate && report.status === "under_review" && (
							<form className="grid gap-3" onSubmit={recordFinding}>
								<div className="grid gap-1">
									<label htmlFor="scam-report-finding">Finding</label>
									<select
										id="scam-report-finding"
										className="bg-background min-h-10 rounded-md border p-2"
										required
										value={finding}
										disabled={change.isPending}
										onChange={event =>
											setFinding(ScamFindingSchema.safeParse(event.target.value).data ?? "")
										}
									>
										<option value="">Select a finding</option>
										{ScamFindingSchema.options.map(value => (
											<option key={value} value={value}>
												{statusText[value]}
											</option>
										))}
									</select>
								</div>
								<label className="grid gap-1">
									Reviewer notes
									<Textarea
										required
										value={notes}
										maxLength={2000}
										rows={4}
										disabled={change.isPending}
										onChange={event => setNotes(event.target.value)}
									/>
								</label>
								<Button
									className="justify-self-start"
									type="submit"
									disabled={change.isPending || !finding || !notes.trim()}
								>
									Save finding
								</Button>
							</form>
						)}
						{canValidate && report.finding && report.status !== "closed" && (
							<Button
								variant="outline"
								disabled={change.isPending}
								onClick={() => change.mutate({ id, action: "close" })}
							>
								Close report
							</Button>
						)}
						{change.isPending && <p role="status">Saving review…</p>}
						{change.isSuccess && <p role="status">Review saved.</p>}
						{change.error && <p role="alert">{change.error.message}</p>}
					</section>
					{canValidate && report.finding === "confirmed_scam" && (
						<section className={panel}>
							<h2 className="text-base font-semibold">Scam pattern</h2>
							{savedPatternId ? (
								<Link className={linkClass} href={`/scam-patterns?id=${savedPatternId}`}>
									View saved scam pattern
								</Link>
							) : (
								<Button
									disabled={createPattern.isPending}
									onClick={() => createPattern.mutate(report.id)}
								>
									{createPattern.isPending ? "Saving scam pattern…" : "Save as scam pattern"}
								</Button>
							)}
							{createPattern.error && <p role="alert">{createPattern.error.message}</p>}
						</section>
					)}
				</>
			)}
		</div>
	)
}

export function ScamReportAccessDenied() {
	return (
		<section className="space-y-2">
			<h1 className="text-2xl font-semibold">Scam Reports</h1>
			<p role="alert">
				Ask an administrator for the <code>scam.reports.view</code> permission.
			</p>
		</section>
	)
}
