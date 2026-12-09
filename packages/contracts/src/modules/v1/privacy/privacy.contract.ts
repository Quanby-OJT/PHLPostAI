import { oc } from "@orpc/contract"

import {
	CreatePrivacyRequestSchema,
	LookupSessionReferenceResultSchema,
	LookupSessionReferenceSchema,
	PrivacyRequestListSchema,
	PrivacyRequestSchema,
} from "./privacy-requests.schema.js"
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

	/**
	 * Access and deletion requests (ADM-7). Every route requires `privacy.requests.manage`.
	 * Fulfilling a request is a plain Nest route (see PrivacyRequestsController): an
	 * access request returns a file, which oRPC cannot stream.
	 */
	requests: {
		create: oc
			.route({
				method: "POST",
				path: "/privacy/requests",
				summary: "Record an access or deletion request",
				description:
					"Finds the Customer Session behind the reference and records a request for it. Returns 404 when the reference matches nothing. Requires privacy.requests.manage.",
				tags: ["Privacy"],
			})
			.input(CreatePrivacyRequestSchema)
			.output(PrivacyRequestSchema),

		list: oc
			.route({
				method: "GET",
				path: "/privacy/requests",
				summary: "List privacy requests",
				description: "Most recent first. Requires privacy.requests.manage.",
				tags: ["Privacy"],
			})
			.output(PrivacyRequestListSchema),

		lookup: oc
			.route({
				method: "POST",
				path: "/privacy/requests/lookup",
				summary: "Check whether a Session Reference has data",
				description:
					"Returns only whether any data matches. Discloses nothing else. Requires privacy.requests.manage and is audited.",
				tags: ["Privacy"],
			})
			.input(LookupSessionReferenceSchema)
			.output(LookupSessionReferenceResultSchema),
	},
}
