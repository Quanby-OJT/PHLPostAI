import { randomUUID } from "node:crypto"
import { eq } from "drizzle-orm"
import type { Pool } from "pg"

import { assistantSettings } from "@repo/db/schema"

import { db } from "@/common/database/database.client"

import { AssistantSettingsRepository } from "./assistant-settings.repository"

const DATABASE_URL = process.env.TEST_DATABASE_URL
const describeWithDatabase = DATABASE_URL ? describe : describe.skip

// The repository imports the shared `db`; point it at the test database.
jest.mock("@/common/database/database.client", () => {
	const { drizzle: connect } = jest.requireActual("drizzle-orm/node-postgres")
	const { Pool: PgPool } = jest.requireActual("pg")
	const { schema: tables } = jest.requireActual("@repo/db/schema")
	return {
		db: connect({
			client: new PgPool({ connectionString: process.env.TEST_DATABASE_URL, max: 2 }),
			schema: tables,
		}),
	}
})

/**
 * ADM-5: turning a retention period Off stores a null value. `assistant_settings.value` is
 * NOT NULL jsonb, so null has to be stored as the JSON value null. Needs TEST_DATABASE_URL.
 */
describeWithDatabase("AssistantSettingsRepository.setMany with null values", () => {
	const repository = new AssistantSettingsRepository()
	const key = `test.null-${randomUUID()}`

	afterAll(async () => {
		await db.delete(assistantSettings).where(eq(assistantSettings.key, key))
		await (db as unknown as { $client: Pool }).$client.end()
	})

	it("saves null over a number and a number over null", async () => {
		await repository.setMany([{ key, value: 90 }], "tester")
		await repository.setMany([{ key, value: null }], "tester")
		const [afterOff] = await db
			.select()
			.from(assistantSettings)
			.where(eq(assistantSettings.key, key))
		expect(afterOff?.value).toBeNull()

		await repository.setMany([{ key, value: 30 }], "tester")
		const [afterOn] = await db
			.select()
			.from(assistantSettings)
			.where(eq(assistantSettings.key, key))
		expect(afterOn?.value).toBe(30)
	})

	it("saves null for a key that did not exist", async () => {
		const fresh = `${key}-fresh`
		await repository.setMany([{ key: fresh, value: null }], "tester")
		const [row] = await db.select().from(assistantSettings).where(eq(assistantSettings.key, fresh))
		expect(row?.value).toBeNull()
		await db.delete(assistantSettings).where(eq(assistantSettings.key, fresh))
	})
})
