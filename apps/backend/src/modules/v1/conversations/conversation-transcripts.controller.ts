import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { v1 } from "@/config/api-versions.config"
import { RbacService } from "@/common/rbac/rbac.service"
import { RequirePermissions } from "@/shared/decorators/require-permissions.decorator"

import { ConversationTranscriptsService } from "./conversation-transcripts.service"
import { withoutLegalHold } from "./transcript-query"

/** Seeing that a Conversation is on legal hold is retention state (ADM-5), not transcript state. */
const LEGAL_HOLD_PERMISSION = "settings.retention.manage"

/**
 * Conversation transcripts (ADM-3). Both routes require
 * `conversations.transcripts.view`. RbacGuard fails closed and writes the
 * `rbac.denied` Audit Entry for a caller without it (403).
 *
 * `legalHold` is returned only to callers who also hold
 * `settings.retention.manage`; for everyone else the field is removed.
 */
@Controller()
export class ConversationTranscriptsController {
	constructor(
		private readonly transcriptsService: ConversationTranscriptsService,
		private readonly rbacService: RbacService
	) {}

	@RequirePermissions("conversations.transcripts.view")
	@Implement(v1.conversations.transcripts.search)
	async search(@Session() session: UserSession) {
		return implement(v1.conversations.transcripts.search).handler(async ({ input }) => {
			const page = await this.transcriptsService.search(input)
			if (await this.rbacService.hasPermission(session.user.id, LEGAL_HOLD_PERMISSION)) return page
			return { ...page, rows: page.rows.map(withoutLegalHold) }
		})
	}

	@RequirePermissions("conversations.transcripts.view")
	@Implement(v1.conversations.transcripts.get)
	async get(@Session() session: UserSession) {
		return implement(v1.conversations.transcripts.get).handler(async ({ input }) => {
			const detail = await this.transcriptsService.get(input.id, session.user.id)
			if (await this.rbacService.hasPermission(session.user.id, LEGAL_HOLD_PERMISSION)) return detail
			return withoutLegalHold(detail)
		})
	}
}
