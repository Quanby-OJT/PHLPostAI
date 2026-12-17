import type { ReactNode } from "react"
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react"

import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@/core/components/ui/card"
import { Skeleton } from "@/core/components/ui/skeleton"
import { cn } from "@/core/lib/utils"

/** A titled card as used on the dashboards: bold title, quiet sub-line, optional action on the right. */
export function Panel({
	title,
	description,
	action,
	className,
	children,
}: {
	title: string
	description?: string
	action?: ReactNode
	className?: string
	children?: ReactNode
}) {
	return (
		<Card className={className}>
			<CardHeader className={action ? "grid-cols-[1fr_auto]" : undefined}>
				<CardTitle className="text-base font-extrabold">{title}</CardTitle>
				{description ? <CardDescription>{description}</CardDescription> : null}
				{action ? <div className="col-start-2 row-span-2 row-start-1">{action}</div> : null}
			</CardHeader>
			{children ? <CardContent>{children}</CardContent> : null}
		</Card>
	)
}

interface StatCardProps {
	icon: IconSvgElement
	label: string
	value: number | undefined
	hint: string
	isLoading?: boolean
	isError?: boolean
}

/** Counter card: label with a soft icon tile, big number, one line of context. */
export function StatCard({ icon, label, value, hint, isLoading, isError }: StatCardProps) {
	return (
		<Card className="gap-3 py-5">
			<CardHeader className="gap-0">
				<div className="flex items-center justify-between gap-2">
					<CardDescription className="font-semibold">{label}</CardDescription>
					<div className="bg-accent text-primary flex size-8 items-center justify-center rounded-lg">
						<HugeiconsIcon icon={icon} strokeWidth={2} className="size-4" />
					</div>
				</div>
				{isLoading ? (
					<Skeleton className="mt-3 h-9 w-16" />
				) : isError ? (
					<p className="text-destructive mt-2 text-[34px] leading-tight font-extrabold tabular-nums">
						—
					</p>
				) : (
					<p className="text-foreground mt-2 text-[34px] leading-tight font-extrabold tracking-tight tabular-nums">
						{value ?? 0}
					</p>
				)}
			</CardHeader>
			<CardContent>
				<p className="text-muted-foreground text-xs">{isError ? "Failed to load" : hint}</p>
			</CardContent>
		</Card>
	)
}

/** "2026-12-03" -> "Dec 3" for the first bar and whenever the month changes, otherwise "4". */
export function dayLabels(dates: string[]): string[] {
	return dates.map((date, index) => {
		const day = Number(date.slice(8, 10))
		const month = Number(date.slice(5, 7))
		const previous = index > 0 ? Number(dates[index - 1]!.slice(5, 7)) : null
		if (previous === month) return String(day)
		const name = new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" }).format(
			new Date(Date.UTC(2000, month - 1, 1))
		)
		return `${name} ${day}`
	})
}

const BAR_TONES = ["bg-chart-3", "bg-chart-2", "bg-chart-1"] as const

/** Label and value on one line, a slim bar under it. Bars share one scale. */
export function BarList({
	items,
	label,
	tones,
	max,
	format = value => value.toLocaleString(),
}: {
	items: { label: string; value: number }[]
	label: string
	tones?: readonly string[]
	/** Value that fills the whole bar. Defaults to the largest item. */
	max?: number
	format?: (value: number) => string
}) {
	if (!items.length) {
		return (
			<p className="text-muted-foreground py-8 text-center text-sm">
				No event data for these filters.
			</p>
		)
	}
	const maximum = max ?? Math.max(...items.map(item => item.value), 0)
	return (
		<div role="img" aria-label={label} className="flex flex-col gap-3.5">
			{items.map((item, index) => (
				<div key={item.label} className="flex flex-col gap-1.5 text-sm">
					<div className="flex items-baseline justify-between gap-3">
						<span className="text-foreground truncate font-medium" title={item.label}>
							{item.label}
						</span>
						<span className="text-muted-foreground shrink-0 tabular-nums">
							{format(item.value)}
						</span>
					</div>
					<div className="bg-accent h-1.5 overflow-hidden rounded-full">
						<div
							className={cn(
								"h-full rounded-full",
								tones?.[index] ?? BAR_TONES[Math.min(index, BAR_TONES.length - 1)]
							)}
							style={{ width: `${maximum ? Math.min(100, (item.value / maximum) * 100) : 0}%` }}
						/>
					</div>
				</div>
			))}
		</div>
	)
}

const SEGMENT_TONES = ["bg-chart-3", "bg-chart-2", "bg-chart-1", "bg-muted-foreground"] as const

/** One stacked bar of shares, with a legend underneath. */
export function ShareBar({
	items,
	label,
}: {
	items: { label: string; value: number }[]
	label: string
}) {
	const total = items.reduce((sum, item) => sum + item.value, 0)
	if (!items.length || total === 0) {
		return (
			<p className="text-muted-foreground py-8 text-center text-sm">
				No event data for these filters.
			</p>
		)
	}
	return (
		<div role="img" aria-label={label} className="flex flex-col gap-4">
			<div className="flex h-3 gap-0.5 overflow-hidden rounded-full">
				{items.map((item, index) => (
					<div
						key={item.label}
						className={SEGMENT_TONES[Math.min(index, SEGMENT_TONES.length - 1)]}
						style={{ width: `${(item.value / total) * 100}%` }}
					/>
				))}
			</div>
			<ul className="flex flex-col gap-2.5 text-sm">
				{items.map((item, index) => (
					<li key={item.label} className="flex items-center justify-between gap-3">
						<span className="flex min-w-0 items-center gap-2">
							<span
								aria-hidden
								className={cn(
									"size-2.5 shrink-0 rounded-[3px]",
									SEGMENT_TONES[Math.min(index, SEGMENT_TONES.length - 1)]
								)}
							/>
							<span className="text-foreground truncate font-medium">{item.label}</span>
						</span>
						<span className="text-muted-foreground tabular-nums">
							{Math.round((item.value / total) * 100)}%
						</span>
					</li>
				))}
			</ul>
		</div>
	)
}
