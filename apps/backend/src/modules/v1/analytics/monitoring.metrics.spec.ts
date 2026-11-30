import { allowanceFlag, summarizeMonitoringRows } from "./monitoring.metrics"

describe("AI monitoring metrics", () => {
	it("reports confident, uncertain, blocked, failed, latency, and retrieval rates", () => {
		const summary = summarizeMonitoringRows(
			[
				{
					message_id: "a",
					answer_kind: "answer",
					confidence: 0.9,
					retrieval_hit: true,
					latency_ms: 100,
					blocked: false,
				},
				{
					message_id: "b",
					answer_kind: "uncertain",
					confidence: 0.4,
					retrieval_hit: false,
					latency_ms: 300,
					blocked: false,
				},
				{
					message_id: "c",
					answer_kind: "refusal",
					confidence: null,
					retrieval_hit: false,
					latency_ms: null,
					blocked: true,
				},
				{
					message_id: null,
					answer_kind: null,
					confidence: null,
					retrieval_hit: false,
					latency_ms: null,
					blocked: false,
				},
			],
			0.7
		)

		expect(summary).toEqual({
			total: 4,
			confidentRate: 0.25,
			uncertainRate: 0.25,
			blockedRate: 0.25,
			failedRate: 0.25,
			medianLatencyMs: 100,
			p95LatencyMs: 300,
			retrievalHitRate: 0.25,
		})
	})

	it.each([
		[null, null],
		[0.799, "normal"],
		[0.8, "warning"],
		[0.999, "warning"],
		[1, "limit"],
		[1.2, "limit"],
	] as const)("flags allowance usage %s as %s", (usage, expected) => {
		expect(allowanceFlag(usage)).toBe(expected)
	})
})
