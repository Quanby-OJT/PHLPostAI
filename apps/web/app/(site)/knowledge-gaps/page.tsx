import type { Metadata } from "next"

import { canAccess } from "@/features/dashboard/lib/access"
import { getAccess } from "@/features/dashboard/server/get-access"
import { KnowledgeGapsView } from "@/features/knowledge-gaps/components/knowledge-gaps-view"

export const metadata: Metadata = {
	title: "Knowledge gaps",
}

export default async function KnowledgeGapsPage() {
	const access = await getAccess()
	const grants = { roles: access.roles, permissions: access.permissions }

	if (!canAccess(grants, { requiredPermission: "knowledge.gaps.view" })) {
		return (
			<div className="p-6">
				<h1 className="text-lg font-semibold">Knowledge gaps</h1>
				<p className="text-muted-foreground mt-2 text-sm" role="alert">
					You do not have permission to view knowledge gaps. Ask an administrator for{" "}
					<code>knowledge.gaps.view</code>.
				</p>
			</div>
		)
	}

	return (
		<KnowledgeGapsView
			canDraft={canAccess(grants, { requiredPermission: "knowledge.articles.manage" })}
		/>
	)
}
