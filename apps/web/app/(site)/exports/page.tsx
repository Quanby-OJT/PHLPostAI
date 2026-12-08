import type { Metadata } from "next"

import { canAccess } from "@/features/dashboard/lib/access"
import { getAccess } from "@/features/dashboard/server/get-access"
import { ExportsView } from "@/features/exports/components/exports-view"

export const metadata: Metadata = {
	title: "Data exports",
}

export default async function ExportsPage() {
	const access = await getAccess()
	const subject = { roles: access.roles, permissions: access.permissions }
	const canExport = canAccess(subject, { requiredPermission: "privacy.exports.create" })

	return <ExportsView canExport={canExport} />
}
