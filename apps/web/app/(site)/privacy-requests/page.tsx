import type { Metadata } from "next"

import { canAccess } from "@/features/dashboard/lib/access"
import { getAccess } from "@/features/dashboard/server/get-access"
import { PrivacyRequestsView } from "@/features/privacy-requests/components/privacy-requests-view"

export const metadata: Metadata = {
	title: "Privacy requests",
}

export default async function PrivacyRequestsPage() {
	const access = await getAccess()
	const subject = { roles: access.roles, permissions: access.permissions }
	const canManage = canAccess(subject, { requiredPermission: "privacy.requests.manage" })

	return <PrivacyRequestsView canManage={canManage} />
}
