import { createServer } from "node:http"
import { jest } from "@jest/globals"
import { Client } from "pg"

import type { CustomerAnswer, ScamReportReceipt, ScamTrends } from "@repo/contracts"

const suite = process.env.ANL5_E2E_PASSWORD ? describe : describe.skip
const api = "http://127.0.0.1:3060/api/v1"
const origin = "http://127.0.0.1:3061"
const todaysDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila", dateStyle: "short" })
const domain = `parcel-${crypto.randomUUID().slice(0, 8)}.com`
const personalSubdomain = "private-recipient"
const path = `/analytics/scam-trends`
const priorDay = "2001-02-03"
const priorTimestamp = "2001-02-02T16:00:00Z"
const privatePath = "private-payment-token"

jest.setTimeout(45_000)

suite("ANL-5 against a real local API and PostgreSQL", () => {
	let db: Client
	let reviewer: string
	let denied: string
	let today: string
	let baseline: ScamTrends
	let result: ScamTrends
	const activeId = crypto.randomUUID()
	const inactiveId = crypto.randomUUID()
	const firstSeen = "2001-01-01T00:00:00.000Z"
	const fixture = createServer((request, response) => {
		void (async () => {
			let body = ""
			for await (const chunk of request) body += String(chunk)
			if (request.url !== "/internal/scam/assess") {
				response.writeHead(404).end()
				return
			}
			const { query } = JSON.parse(body) as { query: string }
			response.writeHead(200, { "Content-Type": "application/json" }).end(
				JSON.stringify({
					maskedQuery: query,
					injection: false,
					language: "en",
					assessment: null,
				})
			)
		})().catch(() => response.writeHead(500).end())
	})

	function request(route: string, body?: object, headers: Record<string, string> = {}) {
		return fetch(api + route, {
			method: body ? "POST" : "GET",
			headers: { origin, ...headers, ...(body && { "Content-Type": "application/json" }) },
			body: body ? JSON.stringify(body) : undefined,
			signal: AbortSignal.timeout(20_000),
		})
	}

	async function login(email: string) {
		const response = await request("/auth/sign-in/email", {
			email,
			password: process.env.ANL5_E2E_PASSWORD,
		})
		expect(response.status).toBe(200)
		const cookie = response.headers
			.getSetCookie()
			.map(value => value.split(";")[0])
			.join("; ")
		expect(cookie).toBeTruthy()
		return cookie
	}

	function trends(date: string, cookie = reviewer) {
		return request(`${path}?startDate=${date}&endDate=${date}`, undefined, { cookie })
	}

	async function fetchTrends(date: string) {
		const response = await trends(date)
		const body = await response.json()
		expect({ status: response.status, ...(response.ok ? {} : { body }) }).toEqual({ status: 200 })
		return body as ScamTrends
	}

	async function assess(query: string, headers: Record<string, string>) {
		const response = await request("/customer/chat/message", { intent: "scam", query }, headers)
		expect(response.status).toBe(200)
		return (await response.json()) as CustomerAnswer
	}

	beforeAll(async () => {
		const target = new URL(process.env.DATABASE_URL ?? "")
		if (target.hostname !== "127.0.0.1" || target.pathname !== "/phlpost_anl5_qa") {
			throw new Error("ANL-5 tests require the dedicated loopback QA database")
		}
		db = new Client({ connectionString: target.href })
		await db.connect()
		await new Promise<void>((resolve, reject) => {
			fixture.once("error", reject)
			fixture.listen(18600, "127.0.0.1", resolve)
		})
		await db.query(
			"update users set two_factor_enabled=false where id in ('seed-user-admin','seed-user-alex')"
		)
		;[reviewer, denied] = await Promise.all([
			login("admin@turbo-template.local"),
			login("alex@turbo-template.local"),
		])
		await db.query(
			"update users set two_factor_enabled=true where id in ('seed-user-admin','seed-user-alex')"
		)
		today = todaysDate.format(new Date())
		baseline = await fetchTrends(today)

		const session = await request("/customer/session", {
			channelCode: "web-widget",
			language: "en",
		})
		expect(session.status).toBe(200)
		const headers = {
			"x-customer-session": ((await session.json()) as { sessionToken: string }).sessionToken,
		}
		const query = `Please pay a redelivery fee. https://${personalSubdomain}.phlpost.gov.ph.${domain}/${privatePath}?customer=private https://phlpost.gov.ph.${domain}/claim`
		const initial = await assess(query, headers)
		const {
			rows: [evidence],
		} = await db.query("select pattern_evidence from scam_submissions where id=$1", [
			initial.scamSubmissionId,
		])
		const signature = {
			...evidence.pattern_evidence,
			keyPhrases: [],
			embeddingModel: "anl5-fixture",
			embedding: [1],
			semantic: false,
		}
		await db.query(
			"insert into scam_patterns (id,title,signature,first_seen,is_active) values ($1,'ANL-5 active',$3,$4,true),($2,'ANL-5 inactive',$3,$4,false)",
			[activeId, inactiveId, signature, firstSeen]
		)

		const matched = await assess(query, headers)
		const unreported = await assess(query, headers)
		expect([matched.matchedScamPatternId, unreported.matchedScamPatternId]).toEqual([
			activeId,
			activeId,
		])

		const receiptResponses = await Promise.all(
			[1, 2].map(() =>
				request("/customer/scam-reports", { submissionId: matched.scamSubmissionId }, headers)
			)
		)
		for (const response of receiptResponses) expect(response.status).toBe(200)
		const receipts = await Promise.all(
			receiptResponses.map(response => response.json() as Promise<ScamReportReceipt>)
		)
		expect(receipts[0]?.reference).toBe(receipts[1]?.reference)
		const reportId = receipts[0]!.reference
		const review = `/scam/reports/${reportId}/review`
		expect((await request(review, { action: "start_review" }, { cookie: reviewer })).status).toBe(
			200
		)
		const attempts = await Promise.all(
			[1, 2].map(() =>
				request(
					review,
					{
						action: "record_finding",
						finding: "confirmed_scam",
						notes: "Private reviewer note",
					},
					{ cookie: reviewer }
				)
			)
		)
		expect(attempts.map(response => response.status).sort()).toEqual([200, 409])
		expect((await request(review, { action: "close" }, { cookie: reviewer })).status).toBe(200)

		const produced = await db.query<{ kind: string; payload: Record<string, unknown> }>(
			"select kind,payload from interaction_events where payload->>'reportId'=$1 or payload->>'submissionId'=$2 order by kind",
			[reportId, matched.scamSubmissionId]
		)
		expect(produced.rows.map(row => row.kind).sort()).toEqual([
			"scam_assessed",
			"scam_report_reviewed",
			"scam_reported",
		])
		expect(produced.rows[0]?.payload).toMatchObject({
			lookalikeDomains: [domain],
			matchedPatternId: activeId,
		})
		const serialized = JSON.stringify(produced.rows)
		for (const value of [
			personalSubdomain,
			privatePath,
			"Private reviewer note",
			"https://",
			"customer=",
		]) {
			expect(serialized).not.toContain(value)
		}

		// Add a duplicate delivery and old data at the Manila midnight boundary.
		const oldSubmission = crypto.randomUUID()
		const historic = {
			submissionId: oldSubmission,
			riskLevel: "low",
			indicators: [],
			lookalikeDomains: [domain],
			matchedPatternId: inactiveId,
		}
		await db.query(
			`insert into interaction_events (conversation_id,kind,category,language,channel_code,payload,occurred_at) values
			($1,'scam_assessed','scam','en','web-widget',$2,now()),
			($1,'scam_assessed','scam','en','web-widget',$3,$4),
			($1,'scam_assessed','scam','en','web-widget',null,$4),
			($1,'scam_reported','scam','en','web-widget',$5,now())`,
			[
				initial.conversationId,
				produced.rows[0]!.payload,
				historic,
				priorTimestamp,
				{ reportId: crypto.randomUUID(), submissionId: oldSubmission },
			]
		)
		result = await fetchTrends(today)
	})

	afterAll(async () => {
		if (fixture.listening) await new Promise<void>(resolve => fixture.close(() => resolve()))
		await db?.end()
	})

	it("AC1 filters dates and breaks down submissions and finalized findings without duplicate counting", async () => {
		const count = (rows: { code: string; count: number }[], code: string) =>
			rows.find(row => row.code === code)?.count ?? 0
		expect(result.daily).toEqual([{ date: today, count: (baseline.daily[0]?.count ?? 0) + 3 }])
		expect(count(result.byRisk, "high")).toBe(count(baseline.byRisk, "high") + 3)
		expect(count(result.byIndicator, "lookalike_domain")).toBe(
			count(baseline.byIndicator, "lookalike_domain") + 3
		)
		expect(count(result.byFinding, "confirmed_scam")).toBe(
			count(baseline.byFinding, "confirmed_scam") + 1
		)
		expect((await fetchTrends(priorDay)).daily).toEqual([
			expect.objectContaining({ date: priorDay }),
		])
		expect((await fetchTrends("2001-02-02")).daily).toEqual([])
	})

	it("AC2 ranks active pattern matches with first and last seen dates", async () => {
		const pattern = result.patterns.find(row => row.id === activeId)
		expect(pattern).toEqual({
			id: activeId,
			title: "ANL-5 active",
			firstSeen,
			lastSeen: expect.any(String),
			matchCount: 2,
		})
		expect(Date.parse(pattern!.lastSeen)).toBeGreaterThan(Date.parse(firstSeen))
		expect((await fetchTrends(priorDay)).patterns.some(row => row.id === inactiveId)).toBe(false)
	})

	it("AC3 counts one public registrable domain per report even when assessed before the range", () => {
		expect(result.domains).toContainEqual({ domain, count: 2 })
		expect(JSON.stringify(result)).not.toMatch(
			/https?:\/\/|private-recipient|private-payment-token|Private reviewer note/
		)
	})

	it("AC4 returns and audits 403 for a signed-in user without scam.reports.view", async () => {
		const response = await trends(today, denied)
		expect(response.status).toBe(403)
		const { rows } = await db.query(
			`select action, "after" from audit_log
			where actor_id='seed-user-alex' and action='rbac.denied' and resource_id like $1
			order by created_at desc limit 1`,
			[`GET /api/v1${path}%`]
		)
		expect(rows).toEqual([
			{
				action: "rbac.denied",
				after: expect.objectContaining({ requiredPermissions: ["scam.reports.view"] }),
			},
		])
	})
})
