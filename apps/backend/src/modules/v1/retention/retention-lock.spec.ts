import { RETENTION_LOCK_KEY, runExclusively, type PoolHandle } from "./retention-lock"

function makeHandle(locked: boolean, unlockFails = false) {
	const client = {
		query: jest.fn(async (sql: string) => {
			if (sql.includes("pg_try_advisory_lock")) return { rows: [{ locked }] }
			if (unlockFails) throw new Error("connection lost")
			return { rows: [] }
		}),
		release: jest.fn(),
	}
	const handle: PoolHandle = { $client: { connect: jest.fn(async () => client as never) } }
	return { handle, client }
}

describe("runExclusively", () => {
	it("runs the job and releases the lock when this instance wins", async () => {
		const { handle, client } = makeHandle(true)
		const run = jest.fn().mockResolvedValue("done")

		await expect(runExclusively(handle, run)).resolves.toEqual({ ran: true, value: "done" })

		expect(client.query).toHaveBeenCalledWith(expect.stringContaining("pg_try_advisory_lock"), [
			RETENTION_LOCK_KEY,
		])
		expect(client.query).toHaveBeenCalledWith(expect.stringContaining("pg_advisory_unlock"), [
			RETENTION_LOCK_KEY,
		])
		expect(client.release).toHaveBeenCalledWith(undefined)
	})

	it("skips the run without running it when another instance holds the lock", async () => {
		const { handle, client } = makeHandle(false)
		const run = jest.fn()

		await expect(runExclusively(handle, run)).resolves.toEqual({ ran: false })

		expect(run).not.toHaveBeenCalled()
		expect(client.release).toHaveBeenCalledWith(undefined)
	})

	it("destroys the connection when unlocking fails, so the lock cannot stay on the pool", async () => {
		const { handle, client } = makeHandle(true, true)

		await expect(runExclusively(handle, async () => "done")).resolves.toEqual({
			ran: true,
			value: "done",
		})

		expect(client.release).toHaveBeenCalledWith(expect.any(Error))
	})

	it("still releases the lock when the run throws", async () => {
		const { handle, client } = makeHandle(true)

		await expect(
			runExclusively(handle, async () => {
				throw new Error("boom")
			})
		).rejects.toThrow("boom")

		expect(client.query).toHaveBeenCalledWith(expect.stringContaining("pg_advisory_unlock"), [
			RETENTION_LOCK_KEY,
		])
	})
})
