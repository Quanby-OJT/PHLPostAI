import { createServer } from "node:http"
import { jest } from "@jest/globals"
import { Client } from "pg"

import type { CustomerAnswer, ScamPatternSummary, ScamReportReceipt } from "@repo/contracts"

const API = process.env.SCM4_E2E_API_URL ?? "http://127.0.0.1:3040/api/v1"
const ORIGIN = process.env.SCM4_E2E_ORIGIN ?? "http://127.0.0.1:3041"
const suite = process.env.SCM4_E2E_PASSWORD ? describe : describe.skip
const run = crypto.randomUUID().slice(0, 8)
const domain = `delivery-${run}.example`
const sender = `operator-${run}@personal.example`
const nearText = "A fee is required before we can attempt another delivery."
const model = `scm4-fixture-${run}`

jest.setTimeout(45_000)

suite("SCM-4 on an isolated local API and PostgreSQL", () => {
	let database: Client
	let reviewer: Record<string, string>
	let denied: Record<string, string>
	let reportId: string
	let patternId: string
	let sourceSubmissionId: string
	let originalThreshold: number | undefined
	let mfaFixtureSet = false
	let customerHeaders: Record<string, string>
	let assessmentsInSession = 0
	const embedded: string[] = []
	const provider = createServer((request, response) => {
		void (async () => {
			let body = ""
			for await (const chunk of request) body += String(chunk)
			const { query } = JSON.parse(body) as { query: string }
			let result: unknown
			if (request.url === "/internal/scam/assess") {
				result = { maskedQuery: query, injection: false, language: "en", assessment: null }
			} else if (request.url === "/internal/scam/embed") {
				embedded.push(query)
				result = {
					embeddingModel: model,
					embedding: query.includes("redelivery fee")
						? [1, 0]
						: query === nearText
							? [0.96, 0.28]
							: [0, 1],
					semantic: true,
				}
			} else {
				response.writeHead(404).end()
				return
			}
			response.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(result))
		})().catch(() => response.writeHead(500).end())
	})

	async function call(
		path: string,
		method: string,
		body?: unknown,
		headers: Record<string, string> = {}
	) {
		return fetch(API + path, {
			method,
			headers: {
				origin: ORIGIN,
				...headers,
				...(body !== undefined && { "Content-Type": "application/json" }),
			},
			body: body === undefined ? undefined : JSON.stringify(body),
			signal: AbortSignal.timeout(20_000),
		})
	}

	async function login(email: string) {
		const response = await call("/auth/sign-in/email", "POST", {
			email,
			password: process.env.SCM4_E2E_PASSWORD,
		})
		expect(response.status).toBe(200)
		const cookie = response.headers
			.getSetCookie()
			.map(value => value.split(";")[0])
			.join("; ")
		expect(cookie).toBeTruthy()
		return { cookie }
	}

	async function assess(query: string) {
		if (!customerHeaders || assessmentsInSession === 5) {
			const response = await call("/customer/session", "POST", {
				channelCode: "web-widget",
				language: "en",
			})
			expect(response.status).toBe(200)
			const { sessionToken } = (await response.json()) as { sessionToken: string }
			customerHeaders = { "x-customer-session": sessionToken }
			assessmentsInSession = 0
		}
		const assessment = await call(
			"/customer/chat/message",
			"POST",
			{ intent: "scam", query },
			customerHeaders
		)
		expect(assessment.status).toBe(200)
		assessmentsInSession++
		const answer = (await assessment.json()) as CustomerAnswer
		expect(answer.scamSubmissionId).toBeTruthy()
		return { answer, headers: customerHeaders }
	}

	async function similarityThreshold(value: number) {
		const response = await call(
			"/assistant/settings",
			"PUT",
			{ scamPatternSimilarityThreshold: value },
			reviewer
		)
		expect(response.status).toBe(200)
		expect(await response.json()).toMatchObject({ scamPatternSimilarityThreshold: value })
	}

	beforeAll(async () => {
		const target = new URL(process.env.DATABASE_URL ?? "")
		const loopback = /^http:\/\/127\.0\.0\.1:\d+$/
		if (
			target.hostname !== "127.0.0.1" ||
			target.pathname !== "/phlpost_scm4_qa" ||
			!loopback.test(new URL(API).origin) ||
			!loopback.test(ORIGIN)
		) {
			throw new Error("SCM-4 tests require the dedicated loopback API and QA database")
		}
		database = new Client({ connectionString: target.href })
		await database.connect()
		const users = ["seed-user-admin", "seed-user-alex"]
		await database.query("update users set two_factor_enabled=false where id=any($1)", [users])
		mfaFixtureSet = true
		;[reviewer, denied] = await Promise.all([
			login("admin@turbo-template.local"),
			login("alex@turbo-template.local"),
		])
		// The isolated users satisfy the MFA guard so this suite exercises the RBAC decision.
		await database.query("update users set two_factor_enabled=true where id=any($1)", [users])
		const { rows } = await database.query<{ value: number }>(
			"select value from assistant_settings where key='scam_pattern_similarity_threshold'"
		)
		originalThreshold = rows[0]?.value
		await new Promise<void>((resolve, reject) => {
			provider.once("error", reject)
			provider.listen(Number(process.env.SCM4_E2E_RAG_PORT ?? "18440"), "127.0.0.1", resolve)
		})
		const { answer, headers } = await assess(
			`From: Private Operator <${sender}>\nDear Synthetic Person,\nYour parcel is on hold. A redelivery fee is required.\nRecipient: Synthetic Person\nPhone: 09123456789\nhttps://${domain}/payment?recipient=Synthetic`
		)
		sourceSubmissionId = answer.scamSubmissionId!
		const report = await call(
			"/customer/scam-reports",
			"POST",
			{ submissionId: sourceSubmissionId },
			headers
		)
		expect(report.status).toBe(200)
		reportId = ((await report.json()) as ScamReportReceipt).reference
	})

	afterAll(async () => {
		try {
			if (mfaFixtureSet) {
				await database.query(
					"update users set two_factor_enabled=false where id in ('seed-user-admin', 'seed-user-alex')"
				)
				if (originalThreshold === undefined) {
					await database.query(
						"delete from assistant_settings where key='scam_pattern_similarity_threshold'"
					)
				} else {
					await database.query(
						"update assistant_settings set value=$1 where key='scam_pattern_similarity_threshold'",
						[originalThreshold]
					)
				}
			}
		} finally {
			if (provider.listening) await new Promise<void>(resolve => provider.close(() => resolve()))
			await database?.end()
		}
	})

	it("AC1 saves a confirmed report once and strips personal data from the signature", async () => {
		expect((await call("/scam/patterns", "POST", { reportId }, reviewer)).status).toBe(409)
		const review = `/scam/reports/${reportId}/review`
		expect((await call(review, "POST", { action: "start_review" }, reviewer)).status).toBe(200)
		expect(
			(
				await call(
					review,
					"POST",
					{
						action: "record_finding",
						finding: "confirmed_scam",
						notes: "Confirmed by QA reviewer",
					},
					reviewer
				)
			).status
		).toBe(200)
		const responses = await Promise.all(
			[1, 2].map(() => call("/scam/patterns", "POST", { reportId }, reviewer))
		)
		expect(responses.map(response => response.status)).toEqual([200, 200])
		const results = await Promise.all(
			responses.map(async response => (await response.json()) as { id: string })
		)
		patternId = results[0]!.id
		expect(results[1]!.id).toBe(patternId)
		const { rows } = await database.query("select signature from scam_patterns where id=$1", [
			patternId,
		])
		expect(rows[0].signature).toMatchObject({
			domains: [expect.stringMatching(/^[a-f0-9]{64}$/)],
			sender: expect.stringMatching(/^[a-f0-9]{64}$/),
			keyPhrases: expect.arrayContaining(["redelivery fee", "parcel is on hold"]),
			embeddingModel: model,
			embedding: [1, 0],
		})
		for (const privateValue of [
			domain,
			sender,
			"Synthetic Person",
			"09123456789",
			"Private Operator",
			"/payment",
		]) {
			expect(JSON.stringify(rows[0].signature)).not.toContain(privateValue)
			expect(embedded.join("\n")).not.toContain(privateValue)
		}
		const audit = await database.query(
			"select id from audit_log where action='scam.pattern.created' and resource_id=$1",
			[patternId]
		)
		expect(audit.rowCount).toBe(1)
	})

	it("AC2 forces High Risk, links the pattern and uses the live similarity threshold", async () => {
		await similarityThreshold(0.98)
		expect((await assess(nearText)).answer.matchedScamPatternId).toBeUndefined()
		const matches = [
			`Notice from the service desk. https://${domain.toUpperCase()}/other`,
			`From: Alternate Display Name <${sender.toUpperCase()}>\nThe service desk is closed today.`,
		]
		for (const query of matches) {
			const { answer } = await assess(query)
			expect(answer).toMatchObject({
				scamAssessment: { riskLevel: "high" },
				matchedScamPatternId: patternId,
			})
			expect(answer.answer).toContain("matches a scam PHLPost has confirmed")
			expect(JSON.stringify(answer)).not.toContain(domain)
			expect(JSON.stringify(answer)).not.toContain(sender)
		}
		expect(
			(await assess(`Notice https://different.${domain}/other`)).answer.matchedScamPatternId
		).toBeUndefined()
		await similarityThreshold(0.95)
		const { answer } = await assess(nearText)
		expect(answer).toMatchObject({
			scamAssessment: { riskLevel: "high" },
			matchedScamPatternId: patternId,
		})
		const persisted = await database.query(
			"select matched_pattern_id from scam_assessments where submission_id=$1",
			[answer.scamSubmissionId]
		)
		expect(persisted.rows[0].matched_pattern_id).toBe(patternId)
	})

	it("AC3 shows first seen, last seen and the number of matching submissions", async () => {
		const response = await call(`/scam/patterns?id=${patternId}`, "GET", undefined, reviewer)
		expect(response.status).toBe(200)
		const { patterns } = (await response.json()) as { patterns: ScamPatternSummary[] }
		const source = await database.query("select created_at from scam_submissions where id=$1", [
			sourceSubmissionId,
		])
		const last = await database.query(
			"select max(s.created_at) as seen from scam_submissions s join scam_assessments a on a.submission_id=s.id where a.matched_pattern_id=$1",
			[patternId]
		)
		expect(patterns).toEqual([
			expect.objectContaining({
				id: patternId,
				firstSeen: source.rows[0].created_at.toISOString(),
				lastSeen: last.rows[0].seen.toISOString(),
				matchCount: 3,
				isActive: true,
			}),
		])
	})

	it("AC4 excludes deactivated patterns until reactivated", async () => {
		const path = `/scam/patterns/${patternId}`
		expect((await call(path, "PATCH", { isActive: false }, reviewer)).status).toBe(200)
		const { answer } = await assess(nearText)
		expect(answer.scamAssessment?.riskLevel).toBe("uncertain")
		expect(answer.matchedScamPatternId).toBeUndefined()
		expect(answer.answer).not.toContain("matches a scam PHLPost has confirmed")
		expect((await call(path, "PATCH", { isActive: true }, reviewer)).status).toBe(200)
		expect((await assess(nearText)).answer.matchedScamPatternId).toBe(patternId)
	})

	it("AC5 denies unauthorized creation and editing and audits both routes", async () => {
		const path = `/scam/patterns/${patternId}`
		expect((await call("/scam/patterns", "POST", { reportId }, denied)).status).toBe(403)
		expect((await call(path, "PATCH", { isActive: false }, denied)).status).toBe(403)
		const { rows } = await database.query(
			`select resource_id, "after" from audit_log where actor_id='seed-user-alex' and action='rbac.denied' and resource_id in ($1,$2)`,
			[`POST ${new URL(`${API}/scam/patterns`).pathname}`, `PATCH ${new URL(API + path).pathname}`]
		)
		expect(new Set(rows.map(row => row.resource_id)).size).toBe(2)
		for (const row of rows) {
			expect(row.after).toMatchObject({
				outcome: "denied",
				requiredPermissions: ["scam.reports.validate"],
			})
		}
	})
})
