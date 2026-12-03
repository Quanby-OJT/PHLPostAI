import { Client } from "pg"

const password = process.env.EVL2_E2E_PASSWORD
const suite = password ? describe : describe.skip
const api = process.env.EVL2_E2E_API_URL ?? "http://127.0.0.1:3130/api/v1"
const origin = process.env.EVL2_E2E_ORIGIN ?? "http://127.0.0.1:3131"

suite("EVL-2 API authorization on isolated PostgreSQL", () => {
	let db: Client

	beforeAll(async () => {
		const database = new URL(process.env.DATABASE_URL ?? "")
		const loopback = /^http:\/\/127\.0\.0\.1:\d+$/
		if (
			database.hostname !== "127.0.0.1" ||
			database.pathname !== "/phlpost_evl2_qa" ||
			!loopback.test(new URL(api).origin) ||
			!loopback.test(origin)
		) {
			throw new Error("EVL-2 authorization tests require the dedicated loopback database and API")
		}
		db = new Client({ connectionString: database.href })
		await db.connect()
	})

	afterAll(async () => {
		await db?.end()
	})

	it("denies a signed-in user without eval.runs.execute, writes an audit denial, and creates no run", async () => {
		const headers = { origin, "content-type": "application/json" }
		const login = await fetch(`${api}/auth/sign-in/email`, {
			method: "POST",
			headers,
			body: JSON.stringify({ email: "alex@turbo-template.local", password }),
		})
		expect(login.status).toBe(200)
		const cookie = login.headers
			.getSetCookie()
			.map(value => value.split(";")[0])
			.join("; ")
		expect(cookie).toBeTruthy()
		await db.query("update users set two_factor_enabled=true where id='seed-user-alex'")
		const {
			rows: [before],
		} = await db.query<{ id: string }>("select coalesce(max(id), 0) as id from audit_log")
		try {
			const response = await fetch(`${api}/eval/runs`, {
				method: "POST",
				headers: { ...headers, cookie },
				body: JSON.stringify({ profile: "evl2" }),
			})
			expect(response.status).toBe(403)
		} finally {
			await db.query("update users set two_factor_enabled=false where id='seed-user-alex'")
		}
		const { rows } = await db.query(
			`select "after" from audit_log
				where id > $1 and actor_id='seed-user-alex' and action='rbac.denied'
				and resource_id='POST /api/v1/eval/runs'`,
			[before?.id ?? "0"]
		)
		expect(rows).toEqual([
			{
				after: expect.objectContaining({
					outcome: "denied",
					requiredPermissions: ["eval.runs.execute"],
				}),
			},
		])
		expect(
			(await db.query("select id from eval_runs where triggered_by='seed-user-alex'")).rowCount
		).toBe(0)
	})
})
