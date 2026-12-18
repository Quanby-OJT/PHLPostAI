import type { IconSvgElement } from "@hugeicons/react"

import { cn } from "@/core/lib/utils"

interface PageHeaderProps {
	title: string
	description?: string
	/** Kept so existing pages compile. The PHLPost design shows the title without an icon tile. */
	icon?: IconSvgElement
	actions?: React.ReactNode
	className?: string
}

export function PageHeader({ title, description, actions, className }: PageHeaderProps) {
	return (
		<div className={cn("flex flex-wrap items-start justify-between gap-4", className)}>
			<div className="min-w-0">
				<h1 className="text-foreground truncate text-[28px] leading-tight font-extrabold tracking-tight">
					{title}
				</h1>
				{description ? <p className="text-muted-foreground mt-1 text-sm">{description}</p> : null}
			</div>
			{actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
		</div>
	)
}
