import { Injectable } from "@nestjs/common"
import { eq, sql } from "drizzle-orm"

import { agentPresence, assistantSettings } from "@repo/db/schema"

import { db, type DbTransaction } from "@/common/database/database.client"

@Injectable()
export class AssistantSettingsRepository {
	async list(transaction?: DbTransaction): Promise<Array<typeof assistantSettings.$inferSelect>> {
		return (transaction ?? db).select().from(assistantSettings)
	}

	/** Saves several settings in one transaction, so a save never applies halfway. */
	async setMany(
		entries: ReadonlyArray<{ key: string; value: unknown }>,
		updatedBy: string,
		presenceDefaultChange?: { from: number; to: number }
	) {
		await db.transaction(async tx => {
			for (const entry of entries) {
				const { key } = entry
				// `value` is NOT NULL jsonb. A JavaScript null would be sent as SQL NULL and fail,
				// so it is stored as the JSON value null ("not set", e.g. a retention period turned Off).
				const value = entry.value === null ? sql`'null'::jsonb` : entry.value
				await tx.insert(assistantSettings).values({ key, value, updatedBy }).onConflictDoUpdate({
					target: assistantSettings.key,
					set: { value, updatedBy },
				})
			}
			if (presenceDefaultChange) {
				await tx
					.update(agentPresence)
					.set({ maxOpenChats: presenceDefaultChange.to, updatedAt: new Date() })
					.where(eq(agentPresence.maxOpenChats, presenceDefaultChange.from))
			}
		})
	}
}
