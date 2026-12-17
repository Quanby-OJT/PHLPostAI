"use client"

import { Bar, CartesianGrid, BarChart as RechartsBarChart, XAxis } from "recharts"

import {
	ChartContainer,
	ChartTooltip,
	ChartTooltipContent,
	type ChartConfig,
} from "@/core/components/ui/chart"

const volumeConfig = {
	value: { label: "Inquiries", color: "var(--chart-3)" },
} satisfies ChartConfig

/** Vertical bars over time, drawn with the shadcn chart (recharts) with dotted guide lines and a tooltip. */
export function BarChart({
	items,
	label,
	emptyText = "No event data for these filters.",
}: {
	items: { label: string; value: number }[]
	label: string
	emptyText?: string
}) {
	if (!items.length) {
		return <p className="text-muted-foreground py-10 text-center text-sm">{emptyText}</p>
	}
	// Keep the label row readable when there are many bars.
	const interval = Math.max(1, Math.ceil(items.length / 16)) - 1
	const data = items.map((item, index) => ({
		key: `${index}`,
		label: item.label,
		value: item.value,
	}))
	return (
		<div role="img" aria-label={label}>
			<ChartContainer config={volumeConfig} className="aspect-auto h-52 w-full justify-start">
				<RechartsBarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 14 }}>
					<CartesianGrid vertical={false} strokeDasharray="1 4" stroke="var(--border)" />
					<XAxis
						dataKey="label"
						tickLine={false}
						axisLine={false}
						tickMargin={8}
						interval={interval}
					/>
					<ChartTooltip
						cursor={{ fill: "var(--accent)" }}
						content={<ChartTooltipContent hideLabel={false} />}
					/>
					<Bar
						dataKey="value"
						fill="var(--color-value)"
						radius={[4, 4, 0, 0]}
						isAnimationActive={false}
					/>
				</RechartsBarChart>
			</ChartContainer>
		</div>
	)
}
