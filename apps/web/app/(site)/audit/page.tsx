import type { Metadata } from "next"

import { canAccess } from "@/features/dashboard/lib/access"
import { getAccess } from "@/features/dashboard/server/get-access"
import { AuditView } from "@/features/audit/components/audit-view"

export const metadata: Metadata = {
	title: "Audit log",
}

export default async function AuditPage() {
	const access = await getAccess()
	const subject = { roles: access.roles, permissions: access.permissions }
	const hasAccess = canAccess(subject, { requiredPermission: "audit.log.view" })
	const canExport = canAccess(subject, { requiredPermission: "audit.log.export" })

	return <AuditView hasAccess={hasAccess} canExport={canExport} />
}
