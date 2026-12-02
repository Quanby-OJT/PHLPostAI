import type { Metadata } from "next"

import { canAccess } from "@/features/dashboard/lib/access"
import { getAccess } from "@/features/dashboard/server/get-access"
import { HelpdeskConnectorsView } from "@/features/helpdesk-connectors/components/helpdesk-connectors-view"

export const metadata: Metadata = { title: "Helpdesk Connectors" }

export default async function HelpdeskConnectorsPage() {
	const access = await getAccess()
	const allowed = canAccess(
		{ roles: access.roles, permissions: access.permissions },
		{ requiredPermission: "escalations.connectors.manage" }
	)
	if (!allowed) {
		return (
			<div className="p-6">
				<h1 className="text-lg font-semibold">Helpdesk Connectors</h1>
				<p className="text-muted-foreground mt-2 text-sm" role="alert">
					You do not have permission to manage helpdesk connectors. Ask an administrator for{" "}
					<code>escalations.connectors.manage</code>.
				</p>
			</div>
		)
	}
	return <HelpdeskConnectorsView />
}
