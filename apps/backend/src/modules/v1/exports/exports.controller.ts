import {
	ConflictException,
	Controller,
	Get,
	HttpException,
	HttpStatus,
	NotFoundException,
	Param,
	ParseUUIDPipe,
	Res,
} from "@nestjs/common"
import { pipeline } from "node:stream/promises"
import { Implement } from "@orpc/nest"
import { implement, ORPCError } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"
import type { Response } from "express"

import { v1 } from "@/config/api-versions.config"
import { RequirePermissions } from "@/shared/decorators/require-permissions.decorator"
import { StrictThrottle } from "@/shared/decorators/strict-throttle.decorator"

import { ExportBundleWorker } from "./export-bundle.worker"
import { ExportsService, type OpenDownloadResult } from "./exports.service"

const PERMISSION = "privacy.exports.create"

function downloadError(result: Exclude<OpenDownloadResult, { kind: "ok" }>): HttpException {
	switch (result.kind) {
		case "not_found":
			return new NotFoundException("Export bundle not found")
		case "not_ready":
			return new ConflictException("Export bundle is not ready yet")
		case "gone":
			return new HttpException(
				"This export has expired and its file has been removed",
				HttpStatus.GONE
			)
	}
}

/**
 * Privacy exports (ADM-6). Every route requires `privacy.exports.create`; RbacGuard fails
 * closed and writes the `rbac.denied` Audit Entry for a caller without it (403).
 */
@Controller()
export class ExportsController {
	constructor(
		private readonly exportsService: ExportsService,
		private readonly worker: ExportBundleWorker
	) {}

	@StrictThrottle()
	@RequirePermissions(PERMISSION)
	@Implement(v1.privacy.exports.create)
	async create(@Session() session: UserSession) {
		return implement(v1.privacy.exports.create).handler(async ({ input }) => {
			const bundle = await this.exportsService.create(input.datasets, session.user.id)
			this.worker.kick()
			return bundle
		})
	}

	@RequirePermissions(PERMISSION)
	@Implement(v1.privacy.exports.list)
	async list() {
		return implement(v1.privacy.exports.list).handler(async () => ({
			bundles: await this.exportsService.list(),
		}))
	}

	@RequirePermissions(PERMISSION)
	@Implement(v1.privacy.exports.get)
	async get() {
		return implement(v1.privacy.exports.get).handler(async ({ input }) => {
			const bundle = await this.exportsService.get(input.id)
			if (!bundle) throw new ORPCError("NOT_FOUND", { message: "Export bundle not found" })
			return bundle
		})
	}

	/**
	 * The archive itself (binary, so a plain Nest route: oRPC is JSON-only). Expired files
	 * are removed on the way: the response is 410 and the request row remains.
	 */
	@Get("v1/privacy/exports/:id/download")
	@RequirePermissions(PERMISSION)
	async download(
		@Param("id", ParseUUIDPipe) id: string,
		@Session() session: UserSession,
		@Res() response: Response
	) {
		const result = await this.exportsService.openDownload(id, session.user.id, new Date())
		if (result.kind !== "ok") {
			throw downloadError(result)
		}
		const { handle } = result
		response.status(200)
		response.setHeader("content-type", "application/gzip")
		response.setHeader("content-disposition", `attachment; filename="${handle.filename}"`)
		response.setHeader("content-length", String(handle.byteSize))
		response.setHeader("x-content-sha256", handle.checksum)
		response.setHeader("cache-control", "no-store")
		try {
			await pipeline(handle.stream, response)
		} catch {
			// The client went away mid-download. The bundle stays available until it expires.
			handle.stream.destroy()
		}
	}
}
