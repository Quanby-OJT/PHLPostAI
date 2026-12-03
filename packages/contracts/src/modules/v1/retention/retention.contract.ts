import { oc } from "@orpc/contract"

import {
	RetentionPreviewSchema,
	RetentionSettingsSchema,
	UpdateRetentionSettingsRequestSchema,
} from "./retention.schema.js"

/**
 * Retention settings and the dry-run preview (ADM-5). Every route requires
 * `settings.retention.manage`; RbacGuard fails closed and audits the denial.
 */
export const retentionContract = {
	settings: {
		get: oc
			.route({
				method: "GET",
				path: "/retention/settings",
				summary: "Get retention periods per data class",
				description:
					"An empty period means the class is not removed. Requires settings.retention.manage.",
				tags: ["Retention"],
			})
			.output(RetentionSettingsSchema),
		update: oc
			.route({
				method: "PUT",
				path: "/retention/settings",
				summary: "Update retention periods per data class",
				description:
					"Replaces all three periods. Each change is audited with the old and new values. Requires settings.retention.manage.",
				tags: ["Retention"],
			})
			.input(UpdateRetentionSettingsRequestSchema)
			.output(RetentionSettingsSchema),
	},
	preview: oc
		.route({
			method: "GET",
			path: "/retention/preview",
			summary: "Preview what the next retention run would remove",
			description:
				"Dry run: reads only, writes nothing and records no audit entry. Requires settings.retention.manage.",
			tags: ["Retention"],
		})
		.output(RetentionPreviewSchema),
}
