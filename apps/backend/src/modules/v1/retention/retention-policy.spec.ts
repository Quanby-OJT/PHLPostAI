import {
	DEFAULT_RETENTION_SETTINGS,
	parseRetentionSettings,
	retentionCutoff,
} from "./retention-policy"

// The package root also loads the ESM-only oRPC contracts, which Jest cannot require.
// The retention schema file is pure Zod, so load it directly.
jest.mock("@repo/contracts", () =>
	jest.requireActual(
		"../../../../../../packages/contracts/src/modules/v1/retention/retention.schema.ts"
	)
)

describe("retention policy", () => {
	it("leaves every class unset by default, so a run removes nothing (PRD open item 5)", () => {
		expect(DEFAULT_RETENTION_SETTINGS).toEqual({
			conversations: { days: null, action: "anonymize" },
			scam_submissions: { days: null, action: "anonymize" },
			escalation_contacts: { days: null, action: "anonymize" },
		})
		expect(parseRetentionSettings(undefined)).toEqual(DEFAULT_RETENTION_SETTINGS)
	})

	it("falls back to unset periods for a stored value that does not match the schema", () => {
		expect(
			parseRetentionSettings({
				conversations: { days: 0, action: "anonymize" },
				scam_submissions: { days: 30, action: "anonymize" },
				escalation_contacts: { days: 30, action: "anonymize" },
			})
		).toEqual(DEFAULT_RETENTION_SETTINGS)
	})

	it("refuses to delete Conversations: their Interaction Events must survive for analytics", () => {
		expect(
			parseRetentionSettings({
				conversations: { days: 30, action: "delete" },
				scam_submissions: { days: null, action: "anonymize" },
				escalation_contacts: { days: null, action: "anonymize" },
			})
		).toEqual(DEFAULT_RETENTION_SETTINGS)
	})

	it("accepts a valid configuration as stored", () => {
		const stored = {
			conversations: { days: 90, action: "anonymize" },
			scam_submissions: { days: 365, action: "delete" },
			escalation_contacts: { days: 30, action: "anonymize" },
		}
		expect(parseRetentionSettings(stored)).toEqual(stored)
	})

	it("computes the cutoff as the period before now", () => {
		const now = new Date("2026-12-02T00:00:00Z")
		expect(retentionCutoff(30, now)).toEqual(new Date("2026-11-02T00:00:00Z"))
	})
})
