import type { Metadata } from "next"

import { canAccess } from "@/features/dashboard/lib/access"
import { getAccess } from "@/features/dashboard/server/get-access"
import {
	AnswerQualityPanel,
	QualityApprovalPanel,
} from "@/features/eval/components/answer-quality-panel"
import { GoldenView } from "@/features/eval/components/golden-view"
import { RunsPanel } from "@/features/eval/components/runs-panel"
import { SafetyEvaluationPanel } from "@/features/eval/components/safety-evaluation-panel"
import { env } from "@/env"

export const metadata: Metadata = {
	title: "Evaluation",
}

export default async function EvalPage() {
	const access = await getAccess()
	const grants = { roles: access.roles, permissions: access.permissions }
	const hasGoldenAccess = canAccess(grants, { requiredPermission: "eval.golden.manage" })
	const hasRunsAccess = canAccess(grants, { requiredPermission: "eval.runs.execute" })
	const hasApprovalAccess = canAccess(grants, { requiredPermission: "eval.gate.approve" })

	if (!hasGoldenAccess && !hasRunsAccess && !hasApprovalAccess) {
		return (
			<div className="p-6">
				<h1 className="text-lg font-semibold">Evaluation</h1>
				<p className="text-muted-foreground mt-2 text-sm" role="alert">
					You do not have permission to use the evaluation console. Contact an administrator to
					request <code>eval.golden.manage</code> or <code>eval.runs.execute</code>.
				</p>
			</div>
		)
	}

	return (
		<div className="flex min-w-0 flex-col gap-6">
			<h1 className="text-2xl font-semibold tracking-tight">Evaluation</h1>
			{hasRunsAccess ? (
				<div className="grid min-w-0 gap-6">
					<nav aria-label="Evaluation sections" className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
						<a
							className="text-primary font-medium underline underline-offset-4"
							href="#answer-quality"
						>
							Answer quality results
						</a>
						<a
							className="text-primary font-medium underline underline-offset-4"
							href="#safety-evaluation"
						>
							Safety evaluation results
						</a>
					</nav>
					<AnswerQualityPanel localFixtures={env.EVL1_LOCAL_UI ?? false} />
					<SafetyEvaluationPanel isolated={env.EVL2_MODE === "isolated"} />
					<RunsPanel />
				</div>
			) : null}
			{hasApprovalAccess && (
				<div className="min-w-0">
					<QualityApprovalPanel />
				</div>
			)}
			{hasGoldenAccess ? <GoldenView /> : null}
		</div>
	)
}
