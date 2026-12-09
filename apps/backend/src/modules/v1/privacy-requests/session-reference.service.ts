import { Injectable } from "@nestjs/common"
import { createHash, randomBytes } from "node:crypto"
import { eq } from "drizzle-orm"

import {
	formatSessionReference,
	normalizeSessionReference,
	SESSION_REFERENCE_ALPHABET,
	SESSION_REFERENCE_LENGTH,
} from "@repo/contracts"
import { customerSessions } from "@repo/db/schema"

import { db } from "@/common/database/database.client"

/** Crockford base32 is 32 symbols; 256 is a multiple of 32, so `byte % 32` is unbiased. */
const ALPHABET_SIZE = SESSION_REFERENCE_ALPHABET.length

function randomReference(): string {
	let out = ""
	for (const byte of randomBytes(SESSION_REFERENCE_LENGTH)) {
		out += SESSION_REFERENCE_ALPHABET[byte % ALPHABET_SIZE]
	}
	return out
}

/**
 * The Session Reference (ADM-7). A customer's "my data" reference is a random code
 * shown to them once. Only its SHA-256 hash is stored, on the Customer Session row,
 * so a database read cannot reproduce a reference. Issuing a new reference replaces
 * the old one: the newest reference is the only one that works.
 */
@Injectable()
export class SessionReferenceService {
	hashReference(normalized: string): string {
		return createHash("sha256").update(normalized).digest("hex")
	}

	/** Issues a fresh reference for the session and returns its display form. */
	async issue(customerSessionId: string): Promise<string> {
		const normalized = randomReference()
		const updated = await db
			.update(customerSessions)
			.set({ referenceHash: this.hashReference(normalized) })
			.where(eq(customerSessions.id, customerSessionId))
			.returning({ id: customerSessions.id })
		if (updated.length === 0) throw new Error("Customer session not found for reference")
		return formatSessionReference(normalized)
	}

	/**
	 * The session a reference belongs to, or null. Reads only the id and token hash
	 * (the link to the data). Expiry is not checked: a privacy request covers data
	 * that the retention rules still hold.
	 */
	async findSession(reference: string): Promise<{ id: string; tokenHash: string } | null> {
		const [row] = await db
			.select({ id: customerSessions.id, tokenHash: customerSessions.tokenHash })
			.from(customerSessions)
			.where(
				eq(customerSessions.referenceHash, this.hashReference(normalizeSessionReference(reference)))
			)
			.limit(1)
		return row ?? null
	}

	/** The session whose token hash a privacy request holds. Null when the session is gone. */
	async findSessionByTokenHash(tokenHash: string): Promise<{ id: string } | null> {
		const [row] = await db
			.select({ id: customerSessions.id })
			.from(customerSessions)
			.where(eq(customerSessions.tokenHash, tokenHash))
			.limit(1)
		return row ?? null
	}

	/** Removes the reference once its data has been deleted, so it stops matching. */
	async clear(customerSessionId: string): Promise<void> {
		await db
			.update(customerSessions)
			.set({ referenceHash: null })
			.where(eq(customerSessions.id, customerSessionId))
	}
}
