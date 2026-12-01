/**
 * ADM-4: audit search and export. Covers the permission keys on the real
 * AuditController (read through the decorator metadata), the outcome derivation,
 * CSV escaping, and a checklist that every privileged route in the ADM ticket set
 * writes its Audit Entry.
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"

import { Reflector } from "@nestjs/core"

import { REQUIRED_PERMISSIONS_KEY } from "@/shared/decorators/require-permissions.decorator"

import { AuditController } from "./audit.controller"
import { deriveOutcome, escapeLike, toAuditEntry, toCsv } from "./audit-log.format"

// ESM-only packages that this Jest setup cannot load; the decorators are the real ones.
jest.mock("./audit-log.service", () => ({ AuditLogService: class {} }))
jest.mock("@thallesp/nestjs-better-auth", () => ({
	Session: () => () => undefined,
}))

jest.mock("@orpc/nest", () => ({
	Implement: () => () => undefined,
}))

jest.mock("@orpc/server", () => ({
	implement: jest.fn(() => ({ handler: jest.fn() })),
}))

jest.mock("@/config/api-versions.config", () => {
	const anything = (): unknown => new Proxy({}, { get: () => anything() })
	return { v1: new Proxy({}, { get: () => anything() }) }
})

const reflector = new Reflector()

function permissionsOf(method: keyof AuditController): string[] {
	return reflector.get<string[]>(REQUIRED_PERMISSIONS_KEY, AuditController.prototype[method] as never) ?? []
}

describe("AuditController permissions", () => {
	it("search requires audit.log.view", () => {
		expect(permissionsOf("search")).toEqual(["audit.log.view"])
	})

	it("export requires both audit.log.view and audit.log.export", () => {
		expect(permissionsOf("export")).toEqual(["audit.log.view", "audit.log.export"])
	})
})

describe("outcome derivation", () => {
	const row = (action: string, after: unknown = null) => ({
		id: 1,
		actorId: "u1",
		actorType: "user" as const,
		action,
		resourceType: "x",
		resourceId: null,
		before: null,
		after,
		createdAt: new Date("2026-11-30T00:00:00Z"),
	})

	it.each(["rbac.denied", "chat.query.refused", "rates.batch.approve_refused", "users.accounts.invite_failed"])(
		"%s with no stored outcome is denied from its suffix",
		action => {
			expect(toAuditEntry(row(action) as never).outcome).toBe("denied")
		}
	)

	it.each(["users.roles.assign", "audit.log.exported", "rates.batch.approve"])(
		"%s with no stored outcome is recorded",
		action => {
			expect(toAuditEntry(row(action) as never).outcome).toBe("recorded")
		}
	)

	it("a stored after.outcome of denied wins, even for an action with no denial suffix", () => {
		expect(toAuditEntry(row("rbac.denied", { outcome: "denied", ip: "10.0.0.1" }) as never).outcome).toBe("denied")
		expect(toAuditEntry(row("users.mfa.reset", { outcome: "denied" }) as never).outcome).toBe("denied")
	})

	it("a stored after.outcome that is not denied is recorded, even when the suffix says denied", () => {
		expect(toAuditEntry(row("chat.query.refused", { outcome: "success" }) as never).outcome).toBe("recorded")
	})

	it("a JSON-null after.outcome falls back to the suffix", () => {
		expect(toAuditEntry(row("rbac.denied", { outcome: null }) as never).outcome).toBe("denied")
	})

	it("returns the id as a string and keeps before/after", () => {
		const entry = toAuditEntry({ ...row("a.b"), before: { v: 1 }, after: { v: 2 } } as never)
		expect(entry.id).toBe("1")
		expect(entry.before).toEqual({ v: 1 })
		expect(entry.after).toEqual({ v: 2 })
	})
})

describe("CSV export", () => {
	const entry = (overrides: Partial<ReturnType<typeof toAuditEntry>>) => ({
		id: "1",
		createdAt: new Date("2026-11-30T00:00:00Z"),
		actorId: "u1",
		actorType: "user",
		action: "a.b",
		resourceType: "r",
		resourceId: "x",
		outcome: "recorded" as const,
		before: null,
		after: null,
		...overrides,
	})

	it("quotes commas, quotes and newlines (RFC 4180)", () => {
		const csv = toCsv([entry({ resourceId: 'he said "hi", then\nleft' })])
		expect(csv).toContain('"he said ""hi"", then\nleft"')
	})

	it.each([
		["equals", "=HYPERLINK(\"http://x\")", "'=HYPERLINK"],
		["plus", "+SUM(1,2)", "'+SUM"],
		["minus", "-2+3", "'-2+3"],
		["at", "@cmd", "'@cmd"],
	])("neutralises a leading %s", (_name, value, expected) => {
		expect(toCsv([entry({ resourceId: value })])).toContain(expected)
	})

	it("neutralises a leading TAB followed by a formula", () => {
		const cell = toCsv([entry({ resourceId: "\t=1+1" })]).split("\r\n")[1]?.split(",")[6]
		expect(cell).toBe("'\t=1+1")
	})

	it("neutralises a leading CR and quotes the cell (it contains a line break)", () => {
		const cell = toCsv([entry({ resourceId: "\r=1+1" })]).split("\r\n")[1]
		expect(cell).toContain("\"'\r=1+1\"")
	})

	it("leaves ordinary values unchanged", () => {
		const cell = toCsv([entry({ resourceId: "plain-value" })]).split("\r\n")[1]?.split(",")[6]
		expect(cell).toBe("plain-value")
	})

	it("serialises before/after as JSON text", () => {
		const csv = toCsv([entry({ after: { role: "Auditor" } })])
		expect(csv).toContain('"{""role"":""Auditor""}"')
	})
})

describe("deriveOutcome", () => {
	it("matches the row-level mapping", () => {
		expect(deriveOutcome("rbac.denied", { outcome: "denied" })).toBe("denied")
		expect(deriveOutcome("a.b", null)).toBe("recorded")
	})
})

describe("escapeLike", () => {
	it("escapes LIKE wildcards so user text matches literally", () => {
		expect(escapeLike("50%_off\\")).toBe("50\\%\\_off\\\\")
	})
})

/**
 * Checklist: each privileged route in the ADM ticket set writes an Audit Entry.
 * Each entry names the action and the source file that must write it. The check
 * fails if the action string is removed from its owning service.
 */
const SRC = join(__dirname, "..", "..", "..")

const PRIVILEGED_ROUTE_AUDITS: Array<{ route: string; action: string; source: string }> = [
	{ route: "ADM-1 POST /rbac/users (create account)", action: "users.accounts.create", source: "modules/v1/rbac/rbac-admin.service.ts" },
	{ route: "ADM-2 reset second factor", action: "users.mfa.reset", source: "modules/v1/rbac/rbac-admin.service.ts" },
	{ route: "ADM-3 GET transcript (view)", action: "conversations.transcript.viewed", source: "modules/v1/conversations/conversation-transcripts.service.ts" },
	{ route: "ADM-4 POST audit export", action: "audit.log.exported", source: "modules/v1/audit/audit-log.service.ts" },
	{ route: "Sign-in: password accepted (no second factor pending)", action: "auth.sign_in.succeeded", source: "../../../packages/auth/src/mfa-audit.ts" },
	{ route: "Sign-in: password refused", action: "auth.sign_in.refused", source: "../../../packages/auth/src/mfa-audit.ts" },
	{ route: "Sign-in: TOTP code verified", action: "auth.mfa.totp_verified", source: "../../../packages/auth/src/mfa-audit.ts" },
	{ route: "Sign-in: TOTP code refused", action: "auth.mfa.totp_refused", source: "../../../packages/auth/src/mfa-audit.ts" },
	{ route: "Sign-in: recovery code used", action: "auth.mfa.recovery_code_used", source: "../../../packages/auth/src/mfa-audit.ts" },
	{ route: "Sign-in: recovery code refused", action: "auth.mfa.recovery_code_refused", source: "../../../packages/auth/src/mfa-audit.ts" },
	{ route: "Any denied privileged route (403)", action: "rbac.denied", source: "shared/guards/rbac.guard.ts" },
]

describe("ADM privileged route audit checklist", () => {
	it.each(PRIVILEGED_ROUTE_AUDITS)("$route writes $action", ({ action, source }) => {
		const text = readFileSync(join(SRC, source), "utf8")
		expect(text).toContain(`"${action}"`)
	})
})
