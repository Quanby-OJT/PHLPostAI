import type { Metadata } from "next"

import { ScamTrendsView } from "@/features/dashboard/components/scam-trends-view"
import { canAccess } from "@/features/dashboard/lib/access"
import { getAccess } from "@/features/dashboard/server/get-access"

export const metadata: Metadata = { title: "Scam Trends" }

export default async function ScamTrendsPage() {
	const access = await getAccess()
	if (!canAccess(access, { requiredPermission: "scam.reports.view" })) {
		return (
			<p className="text-muted-foreground p-6 text-sm" role="alert">
				You need permission to view scam reports to open Scam Trends.
			</p>
		)
	}
	return <ScamTrendsView />
}
