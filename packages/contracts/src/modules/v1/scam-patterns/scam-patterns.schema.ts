import { z } from "zod"

export const ScamPatternIdSchema = z.object({ id: z.uuid() })
export const ScamPatternPageSchema = z.object({
	page: z.coerce.number().int().min(1).max(10000).default(1),
	id: z.uuid().optional(),
})
export const CreateScamPatternSchema = z.strictObject({ reportId: z.uuid() })
export const SetScamPatternActivationSchema = ScamPatternIdSchema.extend({ isActive: z.boolean() })
export const ScamPatternSummarySchema = ScamPatternIdSchema.extend({
	title: z.string(),
	firstSeen: z.iso.datetime(),
	lastSeen: z.iso.datetime(),
	matchCount: z.number().int().nonnegative(),
	isActive: z.boolean(),
})
export const ScamPatternPageResultSchema = z.object({
	patterns: z.array(ScamPatternSummarySchema),
	hasNextPage: z.boolean(),
})

export type ScamPatternSummary = z.infer<typeof ScamPatternSummarySchema>
export type SetScamPatternActivation = z.infer<typeof SetScamPatternActivationSchema>
