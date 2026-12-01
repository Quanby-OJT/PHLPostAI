/**
 * ADM-2 and ADM-4: the after-hook. Sign-in successes and refusals, TOTP and recovery-code results
 * are audited through the registered sink. Confirming the authenticator app extends the session.
 */
import { APIError } from "better-auth/api"
import { afterEach, describe, expect, it, vi } from "vitest"

import {
	createMfaAfterHook,
	MFA_RECOVERY_CODE_REFUSED,
	MFA_RECOVERY_CODE_USED,
	MFA_TOTP_REFUSED,
	MFA_TOTP_VERIFIED,
	SIGN_IN_REFUSED,
	SIGN_IN_SUCCEEDED,
	setAuthAuditSink,
} from "./mfa-audit.js"

function fakeDb() {
	const where = vi.fn().mockResolvedValue(undefined)
	const set = vi.fn(() => ({ where }))
	const update = vi.fn(() => ({ set }))
	// The sign-in branch looks the new session up by token; no row means nothing to cap.
	const limit = vi.fn().mockResolvedValue([])
	const selectWhere = vi.fn(() => ({ limit }))
	const from = vi.fn(() => ({ where: selectWhere }))
	const select = vi.fn(() => ({ from }))
	return { db: { update, select } as never, set }
}

const refused = (code: string) => APIError.from("UNAUTHORIZED", { code, message: "refused" } as never)

describe("ADM-2 after hook", () => {
	afterEach(() => setAuthAuditSink(null))

	it("audits a successful recovery-code sign-in through the registered sink", async () => {
		const sink = vi.fn().mockResolvedValue(undefined)
		setAuthAuditSink(sink)
		const { db } = fakeDb()

		await createMfaAfterHook(db)({
			path: "/two-factor/verify-backup-code",
			context: { returned: { user: { id: "u1" } }, session: null },
		} as never)

		expect(sink).toHaveBeenCalledWith({
			actorId: "u1",
			actorType: "user",
			action: MFA_RECOVERY_CODE_USED,
			resourceType: "user",
			resourceId: "u1",
		})
	})

	it("audits a refused recovery-code attempt without attributing it to a user", async () => {
		const sink = vi.fn().mockResolvedValue(undefined)
		setAuthAuditSink(sink)
		const { db } = fakeDb()

		await createMfaAfterHook(db)({
			path: "/two-factor/verify-backup-code",
			context: { returned: refused("INVALID_BACKUP_CODE"), session: null },
		} as never)

		expect(sink).toHaveBeenCalledWith({
			actorId: null,
			actorType: "system",
			action: MFA_RECOVERY_CODE_REFUSED,
			resourceType: "user",
			resourceId: null,
			after: { outcome: "denied", reason: "INVALID_BACKUP_CODE" },
		})
	})

	it("audits a successful password sign-in for an account without a second factor", async () => {
		const sink = vi.fn().mockResolvedValue(undefined)
		setAuthAuditSink(sink)
		const { db } = fakeDb()

		await createMfaAfterHook(db)({
			path: "/sign-in/email",
			context: { returned: { token: "t", user: { id: "u1", twoFactorEnabled: false } }, session: null },
		} as never)

		expect(sink).toHaveBeenCalledWith({
			actorId: "u1",
			actorType: "user",
			action: SIGN_IN_SUCCEEDED,
			resourceType: "user",
			resourceId: "u1",
		})
	})

	it("does not audit the password step when a second factor is still to be checked", async () => {
		const sink = vi.fn()
		setAuthAuditSink(sink)
		const { db } = fakeDb()

		await createMfaAfterHook(db)({
			path: "/sign-in/email",
			context: { returned: { twoFactorRedirect: true }, session: null },
		} as never)

		expect(sink).not.toHaveBeenCalled()
	})

	it("does not audit the password step for an account whose second factor is still pending, even with a token present", async () => {
		const sink = vi.fn()
		setAuthAuditSink(sink)
		const { db } = fakeDb()

		await createMfaAfterHook(db)({
			path: "/sign-in/email",
			context: {
				returned: { token: "t", user: { id: "u1", twoFactorEnabled: true } },
				session: null,
			},
		} as never)

		expect(sink).not.toHaveBeenCalled()
	})

	it("audits a refused password sign-in with the reason and no user", async () => {
		const sink = vi.fn().mockResolvedValue(undefined)
		setAuthAuditSink(sink)
		const { db } = fakeDb()

		await createMfaAfterHook(db)({
			path: "/sign-in/email",
			context: { returned: refused("INVALID_EMAIL_OR_PASSWORD"), session: null },
		} as never)

		expect(sink).toHaveBeenCalledWith({
			actorId: null,
			actorType: "system",
			action: SIGN_IN_REFUSED,
			resourceType: "user",
			resourceId: null,
			after: { outcome: "denied", reason: "INVALID_EMAIL_OR_PASSWORD" },
		})
	})

	it("audits a verified TOTP code, for sign-in or enrolment", async () => {
		const sink = vi.fn().mockResolvedValue(undefined)
		setAuthAuditSink(sink)
		const { db } = fakeDb()

		await createMfaAfterHook(db)({
			path: "/two-factor/verify-totp",
			context: { returned: { user: { id: "u1" } }, session: null },
		} as never)

		expect(sink).toHaveBeenCalledWith({
			actorId: "u1",
			actorType: "user",
			action: MFA_TOTP_VERIFIED,
			resourceType: "user",
			resourceId: "u1",
		})
	})

	it("audits a refused TOTP code", async () => {
		const sink = vi.fn().mockResolvedValue(undefined)
		setAuthAuditSink(sink)
		const { db } = fakeDb()

		await createMfaAfterHook(db)({
			path: "/two-factor/verify-totp",
			context: { returned: refused("INVALID_CODE"), session: null },
		} as never)

		expect(sink).toHaveBeenCalledWith({
			actorId: null,
			actorType: "system",
			action: MFA_TOTP_REFUSED,
			resourceType: "user",
			resourceId: null,
			after: { outcome: "denied", reason: "INVALID_CODE" },
		})
	})

	it("refuses to complete a refused sign-in when no audit sink is registered", async () => {
		const { db } = fakeDb()

		await expect(
			createMfaAfterHook(db)({
				path: "/sign-in/email",
				context: { returned: refused("INVALID_EMAIL_OR_PASSWORD"), session: null },
			} as never)
		).rejects.toThrow(/audit/)
	})

	it("refuses to complete a recovery sign-in when no audit sink is registered", async () => {
		const { db } = fakeDb()

		await expect(
			createMfaAfterHook(db)({
				path: "/two-factor/verify-backup-code",
				context: { returned: { user: { id: "u1" } }, session: null },
			} as never)
		).rejects.toThrow(/audit/)
	})

	it("extends the current session once the authenticator app is confirmed", async () => {
		const { db, set } = fakeDb()

		await createMfaAfterHook(db)({
			path: "/two-factor/verify-totp",
			context: { returned: { status: true }, session: { session: { id: "s1" } } },
		} as never)

		expect(set).toHaveBeenCalledWith({ expiresAt: expect.any(Date) })
	})
})
