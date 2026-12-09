import { Injectable } from "@nestjs/common"

import type { DbTransaction } from "@/common/database/database.client"
import { retentionDb } from "@/common/database/retention-database.client"
import { AssistantSettingsService } from "@/modules/v1/assistant/assistant-settings.service"
import { RETENTION_KEY_LIST, settingsFromKeyValues } from "@/modules/v1/retention/retention-policy"

import { anonymizeSessionInTransaction, type SessionAnonymizeCounts } from "./session-anonymizer"

/**
 * Runs the session anonymization on the retention handle: the least-privilege role the
 * daily retention job uses (RETENTION_DATABASE_URL). The `scam_submissions` and
 * `escalation_contacts` actions come from Assistant Settings, read the same way the
 * retention job reads them, so a deletion honours the configured action.
 *
 * A deletion request runs entirely in the one transaction opened here: the request is
 * claimed, the session is anonymized, the real counts are stored and the audit entry is
 * written. A failure at any step rolls all of it back, and the request stays `received`.
 * Deployment needs that role to be granted UPDATE on conversations, scam_submissions,
 * escalations and privacy_requests, UPDATE (reference_hash) on customer_sessions, DELETE on
 * customer_sessions, scam_submissions and escalations, and INSERT on audit_log. The ADM-7
 * migration grants the privacy_requests and customer_sessions rights.
 */
@Injectable()
export class SessionAnonymizerService {
	constructor(private readonly settings: AssistantSettingsService) {}

	async inTransaction<T>(
		work: (
			tx: DbTransaction,
			anonymize: (customerSessionId: string, now: Date) => Promise<SessionAnonymizeCounts>
		) => Promise<T>
	): Promise<T> {
		const policy = settingsFromKeyValues(await this.settings.getRetentionValues(RETENTION_KEY_LIST))
		const actions = {
			scamSubmissions: policy.scam_submissions.action,
			escalationContacts: policy.escalation_contacts.action,
		}
		return retentionDb.transaction(tx =>
			work(tx, (customerSessionId, now) =>
				anonymizeSessionInTransaction(tx, customerSessionId, now, actions)
			)
		)
	}
}
