import type { Metadata } from "next"

import { MonitoringView } from "@/features/dashboard/components/monitoring-view"
import { canAccess } from "@/features/dashboard/lib/access"
import { getAccess } from "@/features/dashboard/server/get-access"

export const metadata: Metadata = { title: "AI Service Monitoring" }

export default async function MonitoringPage() {
	const access = await getAccess()
	const profile = { roles: access.roles, permissions: access.permissions }
	const hasAccess = canAccess(profile, { requiredPermission: "analytics.monitoring.view" })
	if (!hasAccess) {
		return (
			<p className="p-6 text-sm" role="alert">
				You need analytics.monitoring.view to see AI service monitoring.
			</p>
		)
	}
	return (
		<MonitoringView
			canConfigure={canAccess(profile, { requiredPermission: "settings.assistant.manage" })}
			canViewTranscripts={canAccess(profile, {
				requiredPermission: "conversations.transcripts.view",
			})}
			canCurateEvaluation={canAccess(profile, { requiredPermission: "eval.golden.manage" })}
		/>
	)
}
