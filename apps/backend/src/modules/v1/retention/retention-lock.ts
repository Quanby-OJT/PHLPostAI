import type { PoolClient } from "pg"

/**
 * Cross-instance lock for the retention run (ADM-5).
 *
 * A Postgres session advisory lock on one pooled connection. Every app instance
 * that starts a run tries the same key; only the first gets it, and the rest skip
 * the run. The lock belongs to the database session, so it is released when that
 * connection closes, even after a crash, and cannot be left held forever.
 */
export const RETENTION_LOCK_KEY = 0x50484c52 // "PHLR"

/** The part of a drizzle node-postgres handle this needs. */
export interface PoolHandle {
	$client: { connect(): Promise<PoolClient> }
}

export type ExclusiveRunResult<T> = { ran: false } | { ran: true; value: T }

/**
 * Runs `run` only if this instance wins the lock. Returns `{ ran: false }` without
 * running anything when another instance holds it.
 *
 * If unlocking fails, the connection is destroyed rather than returned to the pool.
 * Advisory locks are re-entrant per session, so a connection returned with the lock
 * still held would keep it for every later run on that pool.
 */
export async function runExclusively<T>(
	handle: PoolHandle,
	run: () => Promise<T>
): Promise<ExclusiveRunResult<T>> {
	const client = await handle.$client.connect()
	let releaseError: Error | undefined
	try {
		const { rows } = await client.query<{ locked: boolean }>(
			"select pg_try_advisory_lock($1::bigint) as locked",
			[RETENTION_LOCK_KEY]
		)
		if (!rows[0]?.locked) return { ran: false }

		try {
			return { ran: true, value: await run() }
		} finally {
			try {
				await client.query("select pg_advisory_unlock($1::bigint)", [RETENTION_LOCK_KEY])
			} catch (error) {
				releaseError = error instanceof Error ? error : new Error(String(error))
			}
		}
	} finally {
		client.release(releaseError)
	}
}
