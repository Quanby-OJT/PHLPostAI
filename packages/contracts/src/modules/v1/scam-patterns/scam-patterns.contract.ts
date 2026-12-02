import { oc } from "@orpc/contract"

import {
	CreateScamPatternSchema,
	ScamPatternIdSchema,
	ScamPatternPageResultSchema,
	ScamPatternPageSchema,
	SetScamPatternActivationSchema,
} from "./scam-patterns.schema.js"

const tags = ["Scam patterns"]

export const scamPatternsContract = {
	list: oc
		.route({ method: "GET", path: "/scam/patterns", summary: "List scam patterns", tags })
		.input(ScamPatternPageSchema)
		.output(ScamPatternPageResultSchema),
	create: oc
		.route({
			method: "POST",
			path: "/scam/patterns",
			summary: "Save confirmed scam as a pattern",
			tags,
		})
		.input(CreateScamPatternSchema)
		.output(ScamPatternIdSchema),
	setActivation: oc
		.route({
			method: "PATCH",
			path: "/scam/patterns/{id}",
			summary: "Change scam pattern activation",
			tags,
		})
		.input(SetScamPatternActivationSchema)
		.output(ScamPatternIdSchema),
}
