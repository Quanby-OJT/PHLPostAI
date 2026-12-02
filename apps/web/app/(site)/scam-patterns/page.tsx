import type { Metadata } from "next"
import { notFound } from "next/navigation"

import { ScamPatternIdSchema } from "@repo/contracts"

import { canAccess } from "@/features/dashboard/lib/access"
import { getAccess } from "@/features/dashboard/server/get-access"
import { ScamPatternsView } from "@/features/scam-patterns/components/scam-patterns-view"

export const metadata: Metadata = { title: "Scam Patterns" }

export default async function ScamPatternsPage({
	searchParams,
}: {
	searchParams: Promise<{ id?: string }>
}) {
	if (!canAccess(await getAccess(), { requiredPermission: "scam.reports.validate" })) {
		return <p role="alert">You do not have permission to view Scam Patterns.</p>
	}
	const { id } = await searchParams
	if (id !== undefined && !ScamPatternIdSchema.safeParse({ id }).success) notFound()
	return <ScamPatternsView key={id ?? "patterns"} id={id} />
}
