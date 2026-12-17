import { Button } from "@/core/components/ui/button"
import { cn } from "@/core/lib/utils"

/** The rounded frame the admin tables sit in: table on top, pager underneath. */
export function TableCard({ className, ...props }: React.ComponentProps<"div">) {
	return (
		<div
			data-slot="table-card"
			className={cn("bg-card ring-border overflow-hidden rounded-2xl ring-1", className)}
			{...props}
		/>
	)
}

interface TablePagerProps {
	/** Zero-based index of the first row on this page. */
	offset: number
	pageSize: number
	total: number
	onPrevious: () => void
	onNext: () => void
	className?: string
}

/** "Showing 1–5 of 28" with Previous and Next, as in the mockups. */
export function TablePager({
	offset,
	pageSize,
	total,
	onPrevious,
	onNext,
	className,
}: TablePagerProps) {
	const from = total === 0 ? 0 : offset + 1
	const to = Math.min(offset + pageSize, total)
	return (
		<div
			data-slot="table-pager"
			className={cn("flex items-center justify-between gap-3 border-t px-5 py-3", className)}
		>
			<p className="text-muted-foreground text-[13px]">
				Showing {from}–{to} of {total}
			</p>
			<div className="flex gap-2">
				<Button variant="outline" size="sm" onClick={onPrevious} disabled={offset <= 0}>
					Previous
				</Button>
				<Button variant="outline" size="sm" onClick={onNext} disabled={offset + pageSize >= total}>
					Next
				</Button>
			</div>
		</div>
	)
}
