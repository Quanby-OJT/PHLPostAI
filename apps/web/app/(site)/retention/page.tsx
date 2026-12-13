import type { Metadata } from "next"

import { canAccess } from "@/features/dashboard/lib/access"
import { getAccess } from "@/features/dashboard/server/get-access"
import { RetentionView } from "@/features/retention/components/retention-view"

export const metadata: Metadata = {
	title: "Data retention",
}

export default async function RetentionPage() {
	const access = await getAccess()
	const canManage = canAccess(
		{ roles: access.roles, permissions: access.permissions },
		{ requiredPermission: "settings.retention.manage" }
	)

	return <RetentionView canManage={canManage} />
}
