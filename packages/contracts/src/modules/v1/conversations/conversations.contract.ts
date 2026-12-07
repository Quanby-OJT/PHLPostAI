import { oc } from "@orpc/contract"
import { z } from "zod"

import { LegalHoldRequestSchema, LegalHoldResponseSchema } from "../retention/retention.schema.js"
import {
	TranscriptDetailSchema,
	TranscriptPageSchema,
	TranscriptSearchSchema,
} from "./conversations.schema.js"

/**
 * Conversation transcripts (ADM-3). Both routes require
 * `conversations.transcripts.view` (RbacGuard fails closed and audits the
 * denial). Reads only; the detail read writes an Audit Entry per view.
 */
export const conversationsContract = {
	transcripts: {
		search: oc
			.route({
				method: "POST",
				path: "/conversations/transcripts/search",
				summary: "Search conversation transcripts",
				description:
					"Filter by date, category, language, outcome, or reference. Personal data is masked. Requires conversations.transcripts.view.",
				tags: ["Conversations"],
			})
			.input(TranscriptSearchSchema)
			.output(TranscriptPageSchema),
		get: oc
			.route({
				method: "GET",
				path: "/conversations/transcripts/{id}",
				summary: "Open one conversation transcript",
				description:
					"Masked messages with per-answer provenance. Records an audit entry for the view. Requires conversations.transcripts.view.",
				tags: ["Conversations"],
			})
			.input(z.object({ id: z.string().uuid() }))
			.output(TranscriptDetailSchema),
	},
	/** Legal hold (ADM-5). Requires settings.retention.manage; the change is audited. */
	legalHold: {
		update: oc
			.route({
				method: "PUT",
				path: "/conversations/{id}/legal-hold",
				summary: "Set or clear the legal hold on a Conversation",
				description:
					"A held Conversation is skipped by every retention run and listed in the preview. Requires settings.retention.manage.",
				tags: ["Conversations"],
			})
			.input(LegalHoldRequestSchema)
			.output(LegalHoldResponseSchema),
	},
}
