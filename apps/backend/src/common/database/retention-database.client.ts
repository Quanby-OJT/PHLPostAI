import { drizzle } from "drizzle-orm/node-postgres"
import { Pool } from "pg"

import { schema } from "@repo/db/schema"

import { env } from "@/config/env.config"

import { db } from "./database.client"

/**
 * Database handle for the retention job (ADM-5, Flow G).
 *
 * The job runs under its own least-privilege role when RETENTION_DATABASE_URL is
 * set. Without it the job falls back to the application handle, which is wider:
 * the start-up log says so, because a deployment that never sets the variable
 * runs the deletion job with full application rights.
 */
export const retentionDb = env.RETENTION_DATABASE_URL
	? drizzle({
			client: new Pool({ connectionString: env.RETENTION_DATABASE_URL, max: 2 }),
			schema,
		})
	: db

export const retentionUsesOwnRole = env.RETENTION_DATABASE_URL !== undefined
