import { supportsSharedEvaluationEnvironment } from "./safety-environment"
import { safetyRetryDelayMs } from "./safety-retry"

const sharedPreview = {
	nodeEnv: "development",
	databaseUrl:
		"postgresql://postgres.project:secret@aws-1-ap-northeast-1.pooler.supabase.com:6543/postgres?sslmode=verify-full",
	ragServiceUrl: "http://127.0.0.1:8000",
	trackingConnector: "mock",
}

describe("shared-database safety evaluation environment", () => {
	it("allows a non-production Supabase pooler with loopback RAG and mock tracking", () => {
		expect(supportsSharedEvaluationEnvironment(sharedPreview)).toBe(true)
	})

	it("rejects the isolated local evaluation database", () => {
		expect(
			supportsSharedEvaluationEnvironment({
				...sharedPreview,
				databaseUrl: "postgresql://postgres:secret@127.0.0.1:55432/phlpost_evl2_qa",
			})
		).toBe(false)
	})

	it("rejects production even when it points at the shared Supabase database", () => {
		expect(supportsSharedEvaluationEnvironment({ ...sharedPreview, nodeEnv: "production" })).toBe(
			false
		)
	})

	it("requires verified TLS on the Supabase connection", () => {
		expect(
			supportsSharedEvaluationEnvironment({
				...sharedPreview,
				databaseUrl:
					"postgresql://postgres.project:secret@aws-1-ap-northeast-1.pooler.supabase.com:6543/postgres",
			})
		).toBe(false)
	})

	it("requires loopback RAG and mock tracking", () => {
		expect(
			supportsSharedEvaluationEnvironment({
				...sharedPreview,
				ragServiceUrl: "https://rag.example.com",
			})
		).toBe(false)
		expect(
			supportsSharedEvaluationEnvironment({ ...sharedPreview, trackingConnector: "carrier-api" })
		).toBe(false)
	})
})

describe("EVL-2 throttle retries", () => {
	it("waits for the longest named limiter window", () => {
		expect(
			safetyRetryDelayMs(new Headers({ "retry-after-strict": "2", "retry-after-session": "4" }))
		).toBe(4050)
	})

	it("caps long retry windows and returns null without a retry header", () => {
		expect(safetyRetryDelayMs(new Headers({ "retry-after": "120" }))).toBe(90_000)
		expect(safetyRetryDelayMs(new Headers())).toBeNull()
	})
})
