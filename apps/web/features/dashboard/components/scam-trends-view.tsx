"use client"

import { useState, type ReactNode } from "react"

import { ScamTrendsFiltersSchema, type ScamTrends, type ScamTrendsFilters } from "@repo/contracts"

import { Button } from "@/core/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/core/components/ui/card"
import { Input } from "@/core/components/ui/input"
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/core/components/ui/table"
import { useScamTrendsQuery } from "@/features/dashboard/api/analytics.hooks"

import { defaultDashboardDateRange, MiniBarChart } from "./management-dashboard"

const dayTime = new Intl.DateTimeFormat("en-PH", {
	timeZone: "Asia/Manila",
	dateStyle: "medium",
	timeStyle: "short",
})
const DAY_MS = 86_400_000

function TrendCard({ title, children }: { title: string; children: ReactNode }) {
	return (
		<Card>
			<CardHeader>
				<CardTitle>{title}</CardTitle>
			</CardHeader>
			<CardContent>{children}</CardContent>
		</Card>
	)
}

function Breakdown({ title, rows }: { title: string; rows: { code: string; count: number }[] }) {
	return (
		<TrendCard title={title}>
			<MiniBarChart
				compact
				label={title}
				items={rows.map(({ code, count }) => ({
					label: code.replaceAll("_", " ").replace(/^./, letter => letter.toUpperCase()),
					value: count,
				}))}
			/>
		</TrendCard>
	)
}

function SubmissionTimeline({
	daily,
	range,
}: {
	daily: ScamTrends["daily"]
	range: ScamTrendsFilters
}) {
	if (daily.length === 0) {
		return (
			<p className="text-muted-foreground py-8 text-center text-sm">
				No submissions in this period.
			</p>
		)
	}
	const start = Date.parse(range.startDate)
	const end = Date.parse(range.endDate)
	const days = (end - start) / DAY_MS + 1
	const daysPerBar = Math.max(1, Math.ceil(days / 31))
	const counts = Array.from({ length: Math.ceil(days / daysPerBar) }, () => 0)
	for (const { date, count } of daily) {
		const index = Math.floor((Date.parse(date) - start) / (DAY_MS * daysPerBar))
		if (index >= 0 && index < counts.length) counts[index] = (counts[index] ?? 0) + count
	}
	const maximum = Math.max(...counts, 1)
	return (
		<div role="img" aria-label="Daily submissions" className="space-y-2">
			<div
				className="border-border grid h-36 items-end gap-1 border-b"
				style={{ gridTemplateColumns: `repeat(${counts.length}, minmax(0, 1fr))` }}
			>
				{counts.map((count, index) => {
					const first = start + index * daysPerBar * DAY_MS
					const last = Math.min(end, first + (daysPerBar - 1) * DAY_MS)
					const from = new Date(first).toISOString().slice(0, 10)
					const to = new Date(last).toISOString().slice(0, 10)
					const label = from === to ? from : `${from} to ${to}`
					return (
						<div
							key={from}
							title={`${label} · ${count.toLocaleString()}`}
							className="flex h-full items-end justify-center"
						>
							<div
								className="bg-primary/75 w-full max-w-6 rounded-t-sm"
								style={{ height: `${(count / maximum) * 100}%` }}
							/>
						</div>
					)
				})}
			</div>
			<div className="text-muted-foreground flex justify-between text-xs tabular-nums">
				<span>{range.startDate}</span>
				{range.startDate !== range.endDate && <span>{range.endDate}</span>}
			</div>
			{daysPerBar > 1 && (
				<p className="text-muted-foreground text-xs">Up to {daysPerBar} days per bar</p>
			)}
		</div>
	)
}

export function ScamTrendsView() {
	const [filters, setFilters] = useState<ScamTrendsFilters>(defaultDashboardDateRange)
	const [range, setRange] = useState(filters)
	const [dateError, setDateError] = useState(false)
	const { data, isPending, isError } = useScamTrendsQuery(filters)

	return (
		<div className="space-y-6 p-6">
			<h1 className="text-2xl font-semibold">Scam Trends</h1>
			<form
				className="flex flex-wrap items-end gap-3"
				onSubmit={event => {
					event.preventDefault()
					const parsed = ScamTrendsFiltersSchema.safeParse(range)
					setDateError(!parsed.success)
					if (parsed.success) setFilters(parsed.data)
				}}
			>
				<label className="space-y-1 text-sm font-medium">
					<span>Start date</span>
					<Input
						type="date"
						required
						value={range.startDate}
						onChange={event => setRange({ ...range, startDate: event.target.value })}
					/>
				</label>
				<label className="space-y-1 text-sm font-medium">
					<span>End date</span>
					<Input
						type="date"
						required
						value={range.endDate}
						onChange={event => setRange({ ...range, endDate: event.target.value })}
					/>
				</label>
				<Button type="submit">Apply dates</Button>
				<span className="text-muted-foreground pb-2 text-xs">Philippine time</span>
			</form>
			{dateError && (
				<p role="alert" className="text-destructive text-sm">
					Start date must be on or before end date.
				</p>
			)}
			{isPending && (
				<p role="status" className="text-muted-foreground text-sm">
					Loading scam trends…
				</p>
			)}
			{isError && (
				<p role="alert" className="text-destructive text-sm">
					Could not load scam trends.
				</p>
			)}
			{data && (
				<>
					<TrendCard title="Submissions over time">
						<SubmissionTimeline daily={data.daily} range={filters} />
						{data.daily.reduce((total, entry) => total + entry.count, 0) >
							data.byRisk.reduce((total, entry) => total + entry.count, 0) && (
							<p className="text-muted-foreground mt-3 text-xs">
								Some earlier assessments appear only in submission totals.
							</p>
						)}
					</TrendCard>
					<div className="grid gap-4 lg:grid-cols-3">
						<Breakdown title="By risk level" rows={data.byRisk} />
						<Breakdown title="By indicator" rows={data.byIndicator} />
						<Breakdown title="By review finding" rows={data.byFinding} />
					</div>
					<TrendCard title="Most matched active scam patterns">
						{data.patterns.length === 0 ? (
							<p className="text-muted-foreground text-sm">
								No active pattern matches in this period.
							</p>
						) : (
							<Table aria-label="Most matched active scam patterns">
								<TableHeader>
									<TableRow>
										<TableHead>Pattern</TableHead>
										<TableHead>First seen</TableHead>
										<TableHead>Last seen</TableHead>
										<TableHead className="text-right">Matches</TableHead>
									</TableRow>
								</TableHeader>
								<TableBody>
									{data.patterns.map(pattern => (
										<TableRow key={pattern.id}>
											<TableCell>{pattern.title}</TableCell>
											<TableCell>{dayTime.format(new Date(pattern.firstSeen))}</TableCell>
											<TableCell>{dayTime.format(new Date(pattern.lastSeen))}</TableCell>
											<TableCell className="text-right tabular-nums">
												{pattern.matchCount.toLocaleString()}
											</TableCell>
										</TableRow>
									))}
								</TableBody>
							</Table>
						)}
					</TrendCard>
					<TrendCard title="Most reported look-alike domains">
						{data.domains.length === 0 ? (
							<p className="text-muted-foreground text-sm">
								No look-alike domains reported in this period.
							</p>
						) : (
							<Table aria-label="Most reported look-alike domains">
								<TableHeader>
									<TableRow>
										<TableHead>Domain</TableHead>
										<TableHead className="text-right">Reports</TableHead>
									</TableRow>
								</TableHeader>
								<TableBody>
									{data.domains.map(({ domain, count }) => (
										<TableRow key={domain}>
											<TableCell className="font-mono">{domain}</TableCell>
											<TableCell className="text-right tabular-nums">
												{count.toLocaleString()}
											</TableCell>
										</TableRow>
									))}
								</TableBody>
							</Table>
						)}
					</TrendCard>
				</>
			)}
		</div>
	)
}
