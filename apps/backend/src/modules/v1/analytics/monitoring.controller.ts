import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { AuditService } from "@/common/audit/audit.service"
import { v1 } from "@/config/api-versions.config"
import { AssistantSettingsService } from "@/modules/v1/assistant/assistant-settings.service"
import { ConversationService } from "@/modules/v1/customer/conversation.service"
import { RequirePermissions } from "@/shared/decorators/require-permissions.decorator"

import { MonitoringService } from "./monitoring.service"

@Controller()
export class MonitoringController {
	constructor(
		private readonly monitoring: MonitoringService,
		private readonly settings: AssistantSettingsService,
		private readonly conversations: ConversationService,
		private readonly audit: AuditService
	) {}

	@RequirePermissions("analytics.monitoring.view")
	@Implement(v1.analytics.monitoring)
	async report() {
		return implement(v1.analytics.monitoring).handler(({ input }) => this.monitoring.report(input))
	}

	@RequirePermissions("analytics.monitoring.view")
	@Implement(v1.analytics.markInaccurate)
	async markInaccurate(@Session() session: UserSession) {
		return implement(v1.analytics.markInaccurate).handler(async ({ input }) => {
			const marked = await this.conversations.markAnswerInaccurate({
				messageId: input.messageId,
				userId: session.user.id,
				note: input.note,
			})
			await this.audit.writeAudit({
				actorId: session.user.id,
				actorType: "user",
				action: "analytics.answer.mark_inaccurate",
				resourceType: "message",
				resourceId: marked.messageId,
				after: {
					conversationId: marked.conversationId,
					flaggedAt: marked.flaggedAt,
					note: marked.note,
				},
			})
			return { messageId: marked.messageId, flaggedAt: marked.flaggedAt }
		})
	}

	@RequirePermissions("settings.assistant.manage")
	@Implement(v1.analytics.monitoringSettings)
	async updateSettings(@Session() session: UserSession) {
		return implement(v1.analytics.monitoringSettings).handler(async ({ input }) =>
			this.settings.updateMonitoringSettings(input, { userId: session.user.id })
		)
	}
}
