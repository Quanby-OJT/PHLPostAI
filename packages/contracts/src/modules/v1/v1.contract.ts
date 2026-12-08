import { oc } from "@orpc/contract"

import { analyticsContract } from "./analytics/analytics.contract.js"
import { apiKeysContract } from "./apikeys/apikeys.contract.js"
import { assistantContract } from "./assistant/assistant.contract.js"
import { auditContract } from "./audit/audit.contract.js"
import { channelsContract } from "./channels/channels.contract.js"
import { chatContract } from "./chat/chat.contract.js"
import { conversationsContract } from "./conversations/conversations.contract.js"
import { corpusContract } from "./corpus/corpus.contract.js"
import { customerContract } from "./customer/customer.contract.js"
import { evalContract } from "./eval/eval.contract.js"
import { healthContract } from "./health/health.contract.js"
import { knowledgeContract } from "./knowledge/knowledge.contract.js"
import { meContract } from "./me/me.contract.js"
import { opsContract } from "./ops/ops.contract.js"
import { privacyContract } from "./privacy/privacy.contract.js"
import { ratesContract } from "./rates/rates.contract.js"
import { rbacContract } from "./rbac/rbac.contract.js"
import { reportsContract } from "./reports/reports.contract.js"
import { retentionContract } from "./retention/retention.contract.js"
import { scamPatternsContract } from "./scam-patterns/scam-patterns.contract.js"
import { scamReportsContract } from "./scam-reports/scam-reports.contract.js"
import { scamContract } from "./scam/scam.contract.js"
import { trackingContract } from "./tracking/tracking.contract.js"

/**
 * V1 contract router (versioned paths: /v1/health, /v1/chat, etc.)
 * Assembles all v1 feature contracts and applies the /v1 prefix
 */
export const v1Contract = oc.prefix("/v1").router(
	oc.router({
		health: healthContract,
		me: meContract,
		rbac: rbacContract,
		corpus: corpusContract,
		chat: chatContract,
		conversations: conversationsContract,
		apikeys: apiKeysContract,
		eval: evalContract,
		ops: opsContract,
		reports: reportsContract,
		retention: retentionContract,
		privacy: privacyContract,
		analytics: analyticsContract,
		knowledge: knowledgeContract,
		customer: customerContract,
		channels: channelsContract,
		tracking: trackingContract,
		assistant: assistantContract,
		rates: ratesContract,
		scamReports: scamReportsContract,
		scamPatterns: scamPatternsContract,
		scam: scamContract,
		audit: auditContract,
	})
)

export type V1Contract = typeof v1Contract
