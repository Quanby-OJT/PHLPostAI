import { describe, expect, it } from "vitest"

import { findSummaryNumberReferences } from "./analytics.schema.js"

const figures = {
	inquiries: 120,
	previousInquiries: 100,
	escalations: 12,
	previousEscalations: 10,
	escalationRate: 0.1,
	previousEscalationRate: 0.1,
	medianResponseTimeMs: 2500,
	previousMedianResponseTimeMs: 3000,
	p95ResponseTimeMs: null,
	previousP95ResponseTimeMs: null,
	byCategory: [{ code: "tracking", count: 60 }],
	previousByCategory: [{ code: "tracking", count: 50 }],
	sentiment: [{ label: "positive" as const, count: 8, share: 0.8 }],
	previousSentiment: [{ label: "positive" as const, count: 5, share: 0.5 }],
	deflection: { version: 2, numerator: 9, denominator: 12, rate: 0.75 },
	previousDeflection: { version: 2, numerator: 5, denominator: 10, rate: 0.5 },
}

describe("findSummaryNumberReferences", () => {
	it("matches whole values and percentages to supplied aggregate paths deterministically", () => {
		const result = findSummaryNumberReferences(
			"Inquiries rose from 100 to 120. Deflection rate was 75%.",
			figures
		)
		expect(result.map(item => item.matchedFigurePaths)).toEqual([
			["previousInquiries"],
			["inquiries"],
			["deflection.rate"],
		])
	})

	it("flags unsupported numbers while retaining the exact text offsets", () => {
		const [reference] = findSummaryNumberReferences("There were 121 inquiries.", figures)
		expect(reference).toMatchObject({ start: 11, end: 14, text: "121", matchedFigurePaths: [] })
	})

	it("accepts formatted integers and checks decimal values exactly", () => {
		const result = findSummaryNumberReferences(
			"Median time: 2,500 ms; target claim: 0.81.",
			figures
		)
		expect(result[0]?.matchedFigurePaths).toContain("medianResponseTimeMs")
		expect(result[1]?.matchedFigurePaths).toEqual([])
	})

	it("matches percentages only to nearby labeled rate figures with floating-point tolerance", () => {
		const testFigures = {
			...figures,
			escalations: 5,
			deflection: { ...figures.deflection, version: 1, rate: 0.07 },
			previousDeflection: { ...figures.previousDeflection, version: 1, rate: 0.4 },
		}
		const result = findSummaryNumberReferences(
			"Deflection rate: 7%. Escalations: 5. Escalations: 5%. Definition version: 1. Bare 1.",
			testFigures
		)
		expect(result[0]?.matchedFigurePaths).toEqual(["deflection.rate"])
		expect(result[1]?.matchedFigurePaths).toContain("escalations")
		expect(result[2]?.matchedFigurePaths).toEqual([])
		expect(result[3]?.matchedFigurePaths).toEqual([
			"deflection.version",
			"previousDeflection.version",
		])
		expect(result[4]?.matchedFigurePaths).toEqual([])
	})

	it("matches figures from ordinary metric wording, including spelled-out percent", () => {
		const testFigures = {
			...figures,
			previousEscalationRate: 0.08,
			deflection: { ...figures.deflection, rate: 0.07 },
			previousDeflection: { ...figures.previousDeflection, rate: 0.4 },
		}
		const result = findSummaryNumberReferences(
			"Deflection was 7% this period, compared with 40% before. " +
				"The deflection rate was 7 percent. The assistant resolved 9 inquiries; 12 were eligible. " +
				"Escalations were 10 percent. Median response time was 2,500 ms. " +
				"Positive sentiment was 80 percent. Tracking inquiries totaled 60, up from 50.",
			testFigures
		)

		expect(result.map(item => item.matchedFigurePaths)).toEqual([
			["deflection.rate"],
			["previousDeflection.rate"],
			["deflection.rate"],
			["deflection.numerator"],
			["deflection.denominator"],
			["escalationRate"],
			["medianResponseTimeMs"],
			["sentiment[0].share"],
			["byCategory[0].count"],
			["previousByCategory[0].count"],
		])
	})
})
