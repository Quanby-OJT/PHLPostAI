import { oc } from "@orpc/contract"

import {
	CreateExportBundleRequestSchema,
	ExportBundleIdSchema,
	ExportBundleListSchema,
	ExportBundleSchema,
} from "./privacy.schema.js"

/**
 * Privacy exports (ADM-6). Every route requires `privacy.exports.create`; RbacGuard
 * fails closed and writes the `rbac.denied` Audit Entry (403). The archive download
 * is a plain binary route (see ExportsController), because oRPC is JSON-only.
 */
export const privacyContract = {
	exports: {
		create: oc
			.route({
				method: "POST",
				path: "/privacy/exports",
				summary: "Request an export bundle",
				description:
					"Queues a bundle of the selected data sets. It is built in the background. Requires privacy.exports.create and writes an audit entry with the scope.",
				tags: ["Privacy"],
			})
			.input(CreateExportBundleRequestSchema)
			.output(ExportBundleSchema),

		list: oc
			.route({
				method: "GET",
				path: "/privacy/exports",
				summary: "List export bundles",
				description: "Most recent first. Requires privacy.exports.create.",
				tags: ["Privacy"],
			})
			.output(ExportBundleListSchema),

		get: oc
			.route({
				method: "GET",
				path: "/privacy/exports/{id}",
				summary: "Get an export bundle",
				description: "Status and checksum of one bundle. Requires privacy.exports.create.",
				tags: ["Privacy"],
			})
			.input(ExportBundleIdSchema)
			.output(ExportBundleSchema),
	},
}
