import { oc } from "@orpc/contract"

import {
	AuditExportRequestSchema,
	AuditExportSchema,
	AuditPageSchema,
	AuditSearchSchema,
} from "./audit.schema.js"

/**
 * Audit search and export (ADM-4). Search requires `audit.log.view`; export
 * requires both `audit.log.view` and `audit.log.export`. RbacGuard fails closed and audits the denial
 * (403). A successful export writes an `audit.log.exported` Audit Entry.
 */
export const auditContract = {
	entries: {
		search: oc
			.route({
				method: "POST",
				path: "/audit/entries/search",
				summary: "Search audit entries",
				description:
					"Filter by actor, action, target, outcome, or date. Newest first; old and new values included. Requires audit.log.view.",
				tags: ["Audit"],
			})
			.input(AuditSearchSchema)
			.output(AuditPageSchema),

		export: oc
			.route({
				method: "POST",
				path: "/audit/entries/export",
				summary: "Export audit entries",
				description:
					"Download the filtered audit entries as CSV or JSON. Requires audit.log.view and audit.log.export, and writes an Audit Entry for the export.",
				tags: ["Audit"],
			})
			.input(AuditExportRequestSchema)
			.output(AuditExportSchema),
	},
}
