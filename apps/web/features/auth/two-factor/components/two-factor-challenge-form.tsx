"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { ShieldKeyIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { REGEXP_ONLY_DIGITS_AND_CHARS } from "input-otp"

import { Button } from "@/core/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader } from "@/core/components/ui/card"
import { Field, FieldLabel } from "@/core/components/ui/field"
import {
	InputOTP,
	InputOTPGroup,
	InputOTPSeparator,
	InputOTPSlot,
} from "@/core/components/ui/input-otp"
import { authClient } from "@/services/better-auth/auth-client"

/**
 * ADM-2: the lock and the rate limit both answer HTTP 429. Only the lock carries
 * ACCOUNT_TEMPORARILY_LOCKED, so only that gets the 15-minute message. A plain 429 is the
 * plugin's short rate limit, which says nothing about the account being locked.
 */
function messageFor(error: { status?: number; code?: string }): string {
	if (error.code === "ACCOUNT_TEMPORARILY_LOCKED") {
		return "Too many wrong codes. Wait 15 minutes and try again."
	}
	if (error.status === 429) {
		return "Too many attempts. Wait a moment and try again."
	}
	return "That code is not valid. Check it and try again."
}

/**
 * ADM-2: the second step of sign-in. Accepts a one-time code from the authenticator app,
 * or a single-use recovery code. The server counts failures and locks the account for
 * 15 minutes after five wrong codes (HTTP 429).
 */
export function TwoFactorChallengeForm() {
	const router = useRouter()
	const [useRecovery, setUseRecovery] = useState(false)
	const [code, setCode] = useState("")
	const [message, setMessage] = useState<string | null>(null)
	const [pending, setPending] = useState(false)
	const [locked, setLocked] = useState(false)

	async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault()
		setPending(true)
		setMessage(null)
		// Recovery codes are shown as xxxxx-xxxxx; the slots hold the 10 characters only.
		const recoveryCode = code.length === 10 ? `${code.slice(0, 5)}-${code.slice(5)}` : code
		const result = useRecovery
			? await authClient.twoFactor.verifyBackupCode({ code: recoveryCode })
			: await authClient.twoFactor.verifyTotp({ code: code.trim() })
		setPending(false)

		if (result.error) {
			setLocked(result.error.code === "ACCOUNT_TEMPORARILY_LOCKED")
			setMessage(messageFor(result.error))
			// A rejected code must not stay in a full field: typing over it would replace only the
			// last slot, send a garbled code and count as another failed attempt toward the lockout.
			setCode("")
			return
		}
		router.push("/")
		router.refresh()
	}

	const length = useRecovery ? 10 : 6
	const complete = code.trim().length === length

	return (
		<Card className="mx-auto w-full max-w-md">
			<CardHeader>
				<div className="bg-primary/10 text-primary flex size-10 items-center justify-center rounded-lg">
					<HugeiconsIcon icon={ShieldKeyIcon} strokeWidth={2} />
				</div>
				<h1 className="text-2xl font-semibold">Enter your code</h1>
				<CardDescription>
					{useRecovery
						? "Enter one of the recovery codes you saved. Each one works once."
						: "Open your authenticator app and enter the 6-digit code it shows."}
				</CardDescription>
			</CardHeader>
			<CardContent>
				<form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
					<Field>
						<FieldLabel htmlFor="two-factor-code" className="justify-center text-center">
							{useRecovery ? "Recovery code" : "Code from your authenticator app"}
						</FieldLabel>
						{useRecovery ? (
							<InputOTP
								key="recovery"
								id="two-factor-code"
								name="code"
								containerClassName="w-full justify-center"
								maxLength={10}
								pattern={REGEXP_ONLY_DIGITS_AND_CHARS}
								pasteTransformer={text => text.replace(/-/g, "")}
								autoComplete="one-time-code"
								autoFocus
								required
								disabled={locked}
								value={code}
								onChange={setCode}
								aria-invalid={message ? true : undefined}
								aria-describedby={message ? "two-factor-error" : undefined}
							>
								<InputOTPGroup>
									{[0, 1, 2, 3, 4].map(i => (
										<InputOTPSlot key={i} index={i} />
									))}
								</InputOTPGroup>
								<InputOTPSeparator />
								<InputOTPGroup>
									{[5, 6, 7, 8, 9].map(i => (
										<InputOTPSlot key={i} index={i} />
									))}
								</InputOTPGroup>
							</InputOTP>
						) : (
							<InputOTP
								key="totp"
								id="two-factor-code"
								name="code"
								containerClassName="w-full justify-center"
								maxLength={6}
								inputMode="numeric"
								autoComplete="one-time-code"
								autoFocus
								required
								disabled={locked}
								value={code}
								onChange={setCode}
								aria-invalid={message ? true : undefined}
								aria-describedby={message ? "two-factor-error" : undefined}
							>
								<InputOTPGroup>
									<InputOTPSlot index={0} />
									<InputOTPSlot index={1} />
									<InputOTPSlot index={2} />
								</InputOTPGroup>
								<InputOTPSeparator />
								<InputOTPGroup>
									<InputOTPSlot index={3} />
									<InputOTPSlot index={4} />
									<InputOTPSlot index={5} />
								</InputOTPGroup>
							</InputOTP>
						)}
					</Field>
					{message ? (
						<p id="two-factor-error" role="alert" className="text-destructive text-center text-sm">
							{message}
						</p>
					) : null}
					<Button type="submit" disabled={pending || locked || !complete}>
						{pending ? "Checking..." : "Verify"}
					</Button>
					<Button
						type="button"
						variant="link"
						className="text-muted-foreground"
						onClick={() => {
							setUseRecovery(v => !v)
							setCode("")
							setMessage(null)
							setLocked(false)
						}}
					>
						{useRecovery ? "Use an authenticator code instead" : "Use a recovery code instead"}
					</Button>
					<p className="text-muted-foreground text-center text-xs">
						Lost your phone and your recovery codes? Ask an administrator to reset your second
						factor.
					</p>
				</form>
			</CardContent>
		</Card>
	)
}
