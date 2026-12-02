import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	NeededExplanationSchema,
	TrackingConnectorSettingsSchema,
	TrackingConnectorsOverviewSchema,
	UpdateTrackingConnectorSettingsRequestSchema,
	SaveStatusExplanationRequestSchema,
	StatusExplanationIdSchema,
	StatusExplanationSchema,
} from "./tracking.schema.js"

/**
 * Status Explanations (TRK-2) require `tracking.explanations.manage`;
 * connectors (TRK-3) require `tracking.connectors.manage`.
 */
export const trackingContract = {
	explanations: {
		list: oc
			.route({
				method: "GET",
				path: "/tracking/explanations",
				summary: "List status explanations",
				tags: ["Tracking"],
			})
			.output(z.array(StatusExplanationSchema)),
		needed: oc
			.route({
				method: "GET",
				path: "/tracking/explanations/needed",
				summary: "Status codes returned by lookups that have no active explanation",
				tags: ["Tracking"],
			})
			.output(z.array(NeededExplanationSchema)),
		save: oc
			.route({
				method: "PUT",
				path: "/tracking/explanations",
				summary: "Create or replace the explanation for a status code and language",
				description: "Saving also reactivates a deactivated explanation.",
				tags: ["Tracking"],
			})
			.input(SaveStatusExplanationRequestSchema)
			.output(StatusExplanationSchema),
		deactivate: oc
			.route({
				method: "POST",
				path: "/tracking/explanations/{id}/deactivate",
				summary: "Stop showing an explanation",
				tags: ["Tracking"],
			})
			.input(StatusExplanationIdSchema)
			.output(StatusExplanationSchema),
	},
	connectors: {
		overview: oc
			.route({
				method: "GET",
				path: "/tracking/connectors",
				summary: "Health of each tracking connector and the active settings",
				description: "Built from integration_log; contains no customer data.",
				tags: ["Tracking"],
			})
			.output(TrackingConnectorsOverviewSchema),
		update: oc
			.route({
				method: "PUT",
				path: "/tracking/connectors/settings",
				summary: "Change the active connector, timeout, credentials reference, wait or cache time",
				description: "Applies to the next lookup without a deploy and is audited.",
				tags: ["Tracking"],
			})
			.input(UpdateTrackingConnectorSettingsRequestSchema)
			.output(TrackingConnectorSettingsSchema),
	},
}
