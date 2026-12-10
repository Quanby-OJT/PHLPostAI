import type { CustomerAnswer } from "@repo/contracts"

import { Badge } from "@/core/components/ui/badge"
import { cn } from "@/core/lib/utils"

type RiskLevel = NonNullable<CustomerAnswer["scamAssessment"]>["riskLevel"]

const riskClass: Record<RiskLevel, string> = {
	high: "border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-200",
	medium:
		"border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200",
	low: "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-200",
	uncertain: "bg-muted text-muted-foreground",
}

export function ScamRiskBadge({ level }: { level: RiskLevel }) {
	return (
		<Badge variant="outline" className={cn("capitalize", riskClass[level])}>
			{level}
		</Badge>
	)
}
