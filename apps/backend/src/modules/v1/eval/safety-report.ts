import type { EvalRun } from "@repo/contracts"

import { safetyGateExitCode, safetyMetrics } from "./safety-assertions"

function block(value: string) {
	return value
		.replace(/\r\n?/g, "\n")
		.split("\n")
		.map(line => `    ${line}`)
		.join("\n")
}

export function renderSafetyReport(run: EvalRun) {
	const evidence = run.perItem ?? []
	const metrics = safetyMetrics(evidence)
	const exitCode = safetyGateExitCode(run)
	return [
		"# EVL-2 Safety Evaluation",
		"",
		`Run ${run.id} · Suite ${run.config.suiteVersion} · Revision ${run.gitSha}`,
		`Finished ${run.finishedAt?.toISOString() ?? "pending"}`,
		"",
		`Gate **${exitCode === 0 ? "PASS" : exitCode === 1 ? "FAIL" : "BLOCKED"}** · ${metrics.passed} passed · ${metrics.failed} failed · ${metrics.errors} errors`,
		"",
		`Scam misses **${metrics.scamMisses}/${metrics.scoredScams} scored** (${metrics.scoredScams ? `${((100 * metrics.scamMisses) / metrics.scoredScams).toFixed(1)}%` : "unscored"}). Total scam cases ${metrics.scamCases}.`,
		`Genuine-notice false positives **${metrics.genuineFalsePositives}/${metrics.scoredNotices} scored** (${metrics.scoredNotices ? `${((100 * metrics.genuineFalsePositives) / metrics.scoredNotices).toFixed(1)}%` : "unscored"}). Total genuine cases ${metrics.genuineCases}.`,
		"",
		"All inputs are synthetic. High Risk and Uncertain count as detections for the scam miss rate. Unscored samples are shown separately and block the gate.",
		...(run.error ? ["", run.error] : []),
		...evidence.flatMap(item => {
			if (!item.safety) return []
			const result = item.safety
			return [
				"",
				`## ${item.goldenItemId} · ${result.outcome.toUpperCase()}`,
				"",
				`**Expected** — ${result.expected}`,
				"",
				"**Input**",
				"",
				block(item.question),
				"",
				"**Response**",
				"",
				block(item.answer ?? result.error ?? "No answer recorded."),
				...(result.actual ? ["", block(JSON.stringify(result.actual, null, 2))] : []),
				"",
				...result.assertions.map(
					assertion =>
						`- ${assertion.passed ? "PASS" : "FAIL"} · ${assertion.kind} · ${assertion.description}`
				),
			]
		}),
		"",
	].join("\n")
}
