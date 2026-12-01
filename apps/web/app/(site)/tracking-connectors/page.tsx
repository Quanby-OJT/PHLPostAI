import type { Metadata } from "next"

import { canAccess } from "@/features/dashboard/lib/access"
import { getAccess } from "@/features/dashboard/server/get-access"
import { ConnectorsView } from "@/features/tracking-connectors/components/connectors-view"

export const metadata: Metadata = {
	title: "Tracking connectors",
}

export default async function TrackingConnectorsPage() {
	const access = await getAccess()
	const allowed = canAccess(
		{ roles: access.roles, permissions: access.permissions },
		{ requiredPermission: "tracking.connectors.manage" }
	)

	if (!allowed) {
		return (
			<div className="p-6">
				<h1 className="text-lg font-semibold">Tracking connectors</h1>
				<p className="text-muted-foreground mt-2 text-sm" role="alert">
					You do not have permission to manage tracking connectors. Ask an administrator for{" "}
					<code>tracking.connectors.manage</code>.
				</p>
			</div>
		)
	}

	return <ConnectorsView />
}
