import {
	formatSessionReference,
	normalizeSessionReference,
	SESSION_REFERENCE_ALPHABET,
	SessionReferenceSchema,
} from "@repo/contracts"

import { SessionReferenceService } from "./session-reference.service"

jest.mock("@repo/contracts", () =>
	jest.requireActual(
		"../../../../../../packages/contracts/src/modules/v1/privacy/privacy-requests.schema.ts"
	)
)

jest.mock("@/common/database/database.client", () => ({ db: {} }))
jest.mock("@/config/env.config", () => ({ env: { NODE_ENV: "test" } }))

describe("Session Reference (ADM-7)", () => {
	it("uses Crockford base32: no I, L, O, or U, so typed references are unambiguous", () => {
		expect(SESSION_REFERENCE_ALPHABET).toHaveLength(32)
		for (const ch of ["I", "L", "O", "U"]) expect(SESSION_REFERENCE_ALPHABET).not.toContain(ch)
	})

	it("normalizes typed references: spaces, hyphens, and case do not matter", () => {
		expect(normalizeSessionReference(" 7kq2-m9xd 4trw ")).toBe("7KQ2M9XD4TRW")
		expect(SessionReferenceSchema.parse("7kq2-m9xd-4trw")).toBe("7KQ2M9XD4TRW")
	})

	it("rejects a malformed reference before any lookup", () => {
		expect(SessionReferenceSchema.safeParse("7KQ2-M9XD").success).toBe(false)
		expect(SessionReferenceSchema.safeParse("7KQ2-M9XD-4TRI").success).toBe(false)
	})

	it("displays the reference in three groups of four", () => {
		expect(formatSessionReference("7KQ2M9XD4TRW")).toBe("7KQ2-M9XD-4TRW")
	})

	it("stores only a hash of the normalized reference, never the reference itself", () => {
		const service = new SessionReferenceService()
		const hash = service.hashReference("7KQ2M9XD4TRW")
		expect(hash).toMatch(/^[0-9a-f]{64}$/)
		expect(hash).toBe(service.hashReference("7KQ2M9XD4TRW"))
		expect(hash).not.toContain("7KQ2")
	})
})
