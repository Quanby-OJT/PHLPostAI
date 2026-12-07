import {
	DEFAULT_RETENTION_SETTINGS,
	keyValuesFromSettings,
	RETENTION_KEYS,
	retentionCutoff,
	settingsFromKeyValues,
} from "./retention-policy"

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
		expect(settingsFromKeyValues({})).toEqual(DEFAULT_RETENTION_SETTINGS)
	})

	it("reads one Linear key per data class", () => {
		expect(RETENTION_KEYS).toEqual({
			conversationsDays: "retention.conversations_days",
			scamSubmissionsDays: "retention.scam_submissions_days",
			scamSubmissionsAction: "retention.scam_submissions_action",
			escalationContactsDays: "retention.escalation_contacts_days",
			escalationContactsAction: "retention.escalation_contacts_action",
		})
	})

	it("treats an invalid stored value as unset, so corrupt data can only remove less", () => {
		expect(
			settingsFromKeyValues({
				[RETENTION_KEYS.conversationsDays]: 0,
				[RETENTION_KEYS.scamSubmissionsDays]: 30,
				[RETENTION_KEYS.scamSubmissionsAction]: "shred",
			})
		).toEqual(DEFAULT_RETENTION_SETTINGS)
	})

	it("accepts delete for scam submissions and escalation contacts only through their own keys", () => {
		const settings = settingsFromKeyValues({
			[RETENTION_KEYS.conversationsDays]: 90,
			[RETENTION_KEYS.scamSubmissionsDays]: 365,
			[RETENTION_KEYS.scamSubmissionsAction]: "delete",
			[RETENTION_KEYS.escalationContactsDays]: 30,
			[RETENTION_KEYS.escalationContactsAction]: "delete",
		})
		expect(settings).toEqual({
			conversations: { days: 90, action: "anonymize" },
			scam_submissions: { days: 365, action: "delete" },
			escalation_contacts: { days: 30, action: "delete" },
		})
	})

	it("round-trips settings to keys and back", () => {
		const settings = {
			conversations: { days: 60, action: "anonymize" as const },
			scam_submissions: { days: null, action: "anonymize" as const },
			escalation_contacts: { days: 14, action: "delete" as const },
		}
		const entries = keyValuesFromSettings(settings)
		expect(entries.map(entry => entry.key)).toEqual([
			"retention.conversations_days",
			"retention.scam_submissions_days",
			"retention.scam_submissions_action",
			"retention.escalation_contacts_days",
			"retention.escalation_contacts_action",
		])
		expect(settingsFromKeyValues(Object.fromEntries(entries.map(e => [e.key, e.value])))).toEqual(
			settings
		)
	})

	it("computes the cutoff as the period before now", () => {
		const now = new Date("2026-12-02T00:00:00Z")
		expect(retentionCutoff(30, now)).toEqual(new Date("2026-11-02T00:00:00Z"))
	})
})
