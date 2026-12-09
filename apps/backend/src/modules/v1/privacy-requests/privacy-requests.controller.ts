import {
	ConflictException,
	Controller,
	HttpException,
	HttpStatus,
	NotFoundException,
	Param,
	ParseUUIDPipe,
	Post,
	Res,
} from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement, ORPCError } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"
import type { Response } from "express"

import {
	NO_DATA_FOUND_MESSAGE,
	type PrivacyRequest,
	type PrivacyRequestResult,
} from "@repo/contracts"

import { v1 } from "@/config/api-versions.config"
import { RequirePermissions } from "@/shared/decorators/require-permissions.decorator"
import { StrictThrottle } from "@/shared/decorators/strict-throttle.decorator"

import type { PrivacyRequestRow } from "./privacy-requests.repository"
import { PrivacyRequestsService, type FulfilOutcome } from "./privacy-requests.service"

const PERMISSION = "privacy.requests.manage"

function toDto(row: PrivacyRequestRow): PrivacyRequest {
	return {
		id: row.id,
		kind: row.kind,
		status: row.status,
		handledBy: row.handledBy,
		fulfilledAt: row.fulfilledAt,
		result: (row.result ?? null) as PrivacyRequestResult | null,
		createdAt: row.createdAt,
		updatedAt: row.updatedAt,
	}
}

/** Maps a fulfilment outcome to an HTTP error. Only the successful outcome carries data. */
function fulfilError(outcome: Exclude<FulfilOutcome<unknown>, { kind: "ok" }>): HttpException {
	switch (outcome.kind) {
		case "not_found":
			return new NotFoundException("Privacy request not found")
		case "wrong_kind":
			return new ConflictException(
				outcome.expected === "access"
					? "This request is not an access request"
					: "This request is not a deletion request"
			)
		case "not_received":
			return new ConflictException("This request has already been fulfilled")
	}
}

/**
 * Privacy requests (ADM-7). Every route requires `privacy.requests.manage`; RbacGuard
 * fails closed and writes the `rbac.denied` Audit Entry for a caller without it (403).
 * The access file is a binary route, because oRPC is JSON-only.
 */
@Controller()
export class PrivacyRequestsController {
	constructor(private readonly service: PrivacyRequestsService) {}

	@StrictThrottle()
	@RequirePermissions(PERMISSION)
	@Implement(v1.privacy.requests.create)
	async create(@Session() session: UserSession) {
		return implement(v1.privacy.requests.create).handler(async ({ input }) => {
			const outcome = await this.service.create(input, { userId: session.user.id })
			if (outcome.kind === "not_found") {
				throw new ORPCError("NOT_FOUND", { message: NO_DATA_FOUND_MESSAGE })
			}
			return toDto(outcome.request)
		})
	}

	@RequirePermissions(PERMISSION)
	@Implement(v1.privacy.requests.list)
	async list() {
		return implement(v1.privacy.requests.list).handler(async () => ({
			requests: (await this.service.list()).map(toDto),
		}))
	}

	@StrictThrottle()
	@RequirePermissions(PERMISSION)
	@Implement(v1.privacy.requests.lookup)
	async lookup(@Session() session: UserSession) {
		return implement(v1.privacy.requests.lookup).handler(async ({ input }) => ({
			found: await this.service.lookup(input.reference, { userId: session.user.id }),
		}))
	}

	/** Fulfils an access request: the file is the response, and the request is marked fulfilled. */
	@Post("v1/privacy/requests/:id/fulfil-access")
	@StrictThrottle()
	@RequirePermissions(PERMISSION)
	async fulfilAccess(
		@Param("id", ParseUUIDPipe) id: string,
		@Session() session: UserSession,
		@Res() response: Response
	) {
		const outcome = await this.service.fulfilAccess(id, { userId: session.user.id })
		if (outcome.kind !== "ok") throw fulfilError(outcome)
		response.status(200)
		response.setHeader("content-type", "application/json; charset=utf-8")
		response.setHeader("content-disposition", `attachment; filename="${outcome.filename}"`)
		response.setHeader("content-length", String(outcome.body.byteLength))
		response.setHeader("cache-control", "no-store")
		response.end(outcome.body)
	}

	/** Fulfils a deletion request. Returns the counts, including any held or open Conversations left in place. */
	@Post("v1/privacy/requests/:id/fulfil-delete")
	@StrictThrottle()
	@RequirePermissions(PERMISSION)
	async fulfilDeletion(@Param("id", ParseUUIDPipe) id: string, @Session() session: UserSession) {
		const outcome = await this.service.fulfilDeletion(id, { userId: session.user.id })
		if (outcome.kind !== "ok") throw fulfilError(outcome)
		return {
			request: toDto(outcome.request),
			result: outcome.result,
			sessionRemoved: outcome.sessionRemoved,
		}
	}
}
