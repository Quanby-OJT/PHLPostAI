import { Injectable } from "@nestjs/common"
import { and, desc, eq } from "drizzle-orm"

import {
	PRIVACY_REQUEST_LIST_LIMIT,
	type PrivacyRequestKind,
	type PrivacyRequestResult,
} from "@repo/contracts"
import { privacyRequests } from "@repo/db/schema"

import { db, type DbTransaction } from "@/common/database/database.client"

export type PrivacyRequestRow = typeof privacyRequests.$inferSelect

/**
 * Data access for `privacy_requests` (ADM-7). Writes use the application handle, except the two
 * that join a deletion transaction. The status guard is in each write.
 */
@Injectable()
export class PrivacyRequestsRepository {
	async insert(kind: PrivacyRequestKind, sessionTokenHash: string): Promise<PrivacyRequestRow> {
		const [row] = await db
			.insert(privacyRequests)
			.values({ kind, sessionTokenHash, status: "received" })
			.returning()
		if (!row) throw new Error("Failed to record privacy request")
		return row
	}

	findById(id: string): Promise<PrivacyRequestRow | undefined> {
		return db
			.select()
			.from(privacyRequests)
			.where(eq(privacyRequests.id, id))
			.limit(1)
			.then(rows => rows[0])
	}

	list(): Promise<PrivacyRequestRow[]> {
		return db
			.select()
			.from(privacyRequests)
			.orderBy(desc(privacyRequests.createdAt), desc(privacyRequests.id))
			.limit(PRIVACY_REQUEST_LIST_LIMIT)
	}

	/**
	 * Marks a request fulfilled. Only a `received` request can be fulfilled, so two
	 * concurrent fulfilments cannot both succeed. Returns false when nothing changed.
	 */
	async markFulfilled(
		id: string,
		handledBy: string,
		result: PrivacyRequestResult,
		now: Date
	): Promise<boolean> {
		const updated = await db
			.update(privacyRequests)
			.set({ status: "fulfilled", handledBy, fulfilledAt: now, result, updatedAt: now })
			.where(and(eq(privacyRequests.id, id), eq(privacyRequests.status, "received")))
			.returning({ id: privacyRequests.id })
		return updated.length > 0
	}

	/**
	 * First statement of a deletion transaction: takes the `received` request or returns false.
	 * The row lock this takes is held until commit, so a parallel caller waits, then finds the
	 * request already fulfilled and does nothing.
	 */
	async claimForFulfilment(
		tx: Pick<DbTransaction, "update">,
		id: string,
		handledBy: string,
		now: Date
	): Promise<boolean> {
		const claimed = await tx
			.update(privacyRequests)
			.set({ status: "fulfilled", handledBy, fulfilledAt: now, updatedAt: now })
			.where(and(eq(privacyRequests.id, id), eq(privacyRequests.status, "received")))
			.returning({ id: privacyRequests.id })
		return claimed.length > 0
	}

	/** Stores the real counts on a request claimed in the same transaction. */
	async recordResult(
		tx: Pick<DbTransaction, "update">,
		id: string,
		result: PrivacyRequestResult
	): Promise<void> {
		await tx.update(privacyRequests).set({ result }).where(eq(privacyRequests.id, id))
	}
}
