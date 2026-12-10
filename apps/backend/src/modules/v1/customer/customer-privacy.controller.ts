import {
	Controller,
	Get,
	Header,
	Headers,
	Post,
	Res,
	UnauthorizedException,
	UseGuards,
} from "@nestjs/common"
import { AllowAnonymous } from "@thallesp/nestjs-better-auth"
import type { Response } from "express"

import type { CustomerReferenceResponse } from "@repo/contracts"

import { SessionDataExportService } from "@/modules/v1/privacy-requests/session-data-export.service"
import { SessionReferenceService } from "@/modules/v1/privacy-requests/session-reference.service"
import { SessionThrottle } from "@/shared/decorators/session-throttle.decorator"
import { StrictThrottle } from "@/shared/decorators/strict-throttle.decorator"

import { AllowedOriginGuard } from "./allowed-origin.guard"
import { CustomerSessionService, type CustomerSessionRow } from "./customer-session.service"

/**
 * The customer's own "my data" (ADM-7). Both routes are anonymous and bound to the
 * Customer Session token in `x-customer-session`, like the rest of the public chat.
 * The customer sees a Session Reference (issued on request) and can download their
 * own conversations from this browser. Nothing here changes any data.
 */
@Controller()
export class CustomerPrivacyController {
	constructor(
		private readonly customerSessionService: CustomerSessionService,
		private readonly references: SessionReferenceService,
		private readonly exports: SessionDataExportService
	) {}

	/** Issues a new reference for this session. The previous one stops working. */
	@Post("v1/customer/privacy/reference")
	@Header("Cache-Control", "no-store")
	@AllowAnonymous()
	@StrictThrottle()
	@SessionThrottle()
	@UseGuards(AllowedOriginGuard)
	async issueReference(
		@Headers("x-customer-session") sessionToken: string | undefined
	): Promise<CustomerReferenceResponse> {
		const session = await this.requireSession(sessionToken)
		return { reference: await this.references.issue(session.id) }
	}

	/** The customer's own conversations as a JSON file (the same format as the staff access file). */
	@Get("v1/customer/privacy/data")
	@AllowAnonymous()
	@SessionThrottle()
	@UseGuards(AllowedOriginGuard)
	async downloadOwnData(
		@Headers("x-customer-session") sessionToken: string | undefined,
		@Res() response: Response
	) {
		const session = await this.requireSession(sessionToken)
		const file = await this.exports.build(session.id)
		response.status(200)
		response.setHeader("content-type", "application/json; charset=utf-8")
		response.setHeader("content-disposition", 'attachment; filename="phlpost-my-data.json"')
		response.setHeader("content-length", String(file.body.byteLength))
		response.setHeader("cache-control", "no-store")
		response.end(file.body)
	}

	/** Same answer for a missing, unknown, or idle token, so the route cannot test whether a token exists. */
	private async requireSession(sessionToken: string | undefined): Promise<CustomerSessionRow> {
		const session = sessionToken ? await this.customerSessionService.resolve(sessionToken) : null
		if (!session) throw new UnauthorizedException("Invalid or expired customer session")
		return session
	}
}
