import type { SQL } from "drizzle-orm"
import { PgDialect } from "drizzle-orm/pg-core"

import { db } from "@/common/database/database.client"

import {
	customerServicePerformanceReport,
	customerServiceReports,
	inquiryCategoriesReport,
} from "./customer-service-reports"

jest.mock("@orpc/server", () => ({
	ORPCError: class ORPCError extends Error {
		code: string
		constructor(code: string, options?: { message?: string }) {
			super(options?.message ?? code)
			this.code = code
		}
	},
}))

jest.mock("@/common/database/database.client", () => ({ db: { execute: jest.fn() } }))

const mockExecute = db.execute as jest.Mock

describe("ANL-7 customer service reports", () => {
	beforeEach(() => jest.clearAllMocks())

	it("registers the five standard customer-service report definitions", () => {
		expect(customerServiceReports.map(report => report.definition.key)).toEqual([
			"customer-service-performance",
			"inquiry-categories",
			"escalations",
			"scam-reporting",
			"knowledge-gaps",
		])
	})

	it("reports deflection counts separately for every KPI definition version", async () => {
		mockExecute
			.mockResolvedValueOnce({ rows: [{ value: 8 }] })
			.mockResolvedValueOnce({ rows: [{ category: "tracking", value: 4 }] })
			.mockResolvedValueOnce({ rows: [{ numerator: 2, denominator: 8 }] })
			.mockResolvedValueOnce({ rows: [{ average_ms: 500, p95_ms: 900 }] })
			.mockResolvedValueOnce({ rows: [{ value: 3 }] })
			.mockResolvedValueOnce({
				rows: [
					{ category: "scam_assessed", value: 2 },
					{ category: "scam_reported", value: 1 },
				],
			})
			.mockResolvedValueOnce({
				rows: [
					{ version: 1, numerator: 2, denominator: 4 },
					{ version: 2, numerator: 3, denominator: 6 },
				],
			})

		const result = await customerServicePerformanceReport.run(
			{ dateFrom: "2026-11-01", dateTo: "2026-11-30" },
			1,
			100
		)
		const deflection = result.rows.filter(row => row["measure"] === "Deflection rate")
		const deflectionQuery = mockExecute.mock.calls[6]?.[0] as SQL
		const compiledQuery = new PgDialect().sqlToQuery(deflectionQuery)

		expect(deflection).toEqual([
			expect.objectContaining({ definitionVersion: 1, numerator: 2, denominator: 4, value: 0.5 }),
			expect.objectContaining({ definitionVersion: 2, numerator: 3, denominator: 6, value: 0.5 }),
		])
		expect(compiledQuery.sql).toContain("v.definition_code = 'deflection_rate'")
		expect(compiledQuery.sql).toContain("excludeEscalated")
		expect(compiledQuery.sql).toContain("excludeUncertainOrBlocked")
		expect(compiledQuery.sql).toContain("'answer_blocked', 'injection_refused'")
		expect(compiledQuery.sql).not.toContain("answerKind' = 'uncertain'")
		expect(result.rows.map(row => row["measure"])).toEqual(
			expect.arrayContaining([
				"Conversation volume",
				"Inquiry category volume",
				"Escalation rate",
				"Average response time",
				"95th percentile response time",
				"Sentiment labels",
				"Scam assessments",
				"Scam reports",
			])
		)
	})

	it("rejects reversed report periods before querying", async () => {
		await expect(
			inquiryCategoriesReport.run({ dateFrom: "2026-11-30", dateTo: "2026-11-01" }, 1, 50)
		).rejects.toMatchObject({ code: "BAD_REQUEST" })
		expect(mockExecute).not.toHaveBeenCalled()
	})

	it("rejects impossible calendar dates before querying", async () => {
		await expect(
			inquiryCategoriesReport.run({ dateFrom: "2026-02-30" }, 1, 50)
		).rejects.toMatchObject({ code: "BAD_REQUEST" })
		expect(mockExecute).not.toHaveBeenCalled()
	})
})
