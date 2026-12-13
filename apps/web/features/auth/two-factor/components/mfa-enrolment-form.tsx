"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Copy01Icon, Key01Icon, SmartPhone01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { QRCodeSVG } from "qrcode.react"
import { toast } from "sonner"

import { Alert, AlertDescription } from "@/core/components/ui/alert"
import { Button } from "@/core/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader } from "@/core/components/ui/card"
import { Checkbox } from "@/core/components/ui/checkbox"
import { Field, FieldLabel } from "@/core/components/ui/field"
import { Input } from "@/core/components/ui/input"
import {
	InputOTP,
	InputOTPGroup,
	InputOTPSeparator,
	InputOTPSlot,
} from "@/core/components/ui/input-otp"
import { authClient } from "@/services/better-auth/auth-client"

type Enrolment = { secret: string; totpURI: string; backupCodes: string[] }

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
 * ADM-2: enrolment for an account without a second factor. The person confirms their
 * password, adds the key to an authenticator app, saves the recovery codes, and proves
 * the app works by entering one code. Until that code is accepted the second factor is
 * not active, and the server holds the session to enrolment.
 */
export function MfaEnrolmentForm() {
	const router = useRouter()
	const [password, setPassword] = useState("")
	const [enrolment, setEnrolment] = useState<Enrolment | null>(null)
	const [code, setCode] = useState("")
	const [message, setMessage] = useState<string | null>(null)
	const [pending, setPending] = useState(false)
	const [saved, setSaved] = useState(false)

	async function copy(text: string, label: string) {
		try {
			await navigator.clipboard.writeText(text)
			toast.success(`${label} copied`)
		} catch {
			toast.error("Could not copy. Select the text and copy it instead.")
		}
	}

	async function start(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault()
		setPending(true)
		setMessage(null)
		const result = await authClient.twoFactor.enable({ password })
		setPending(false)
		const data = result.data
		if (result.error || !data || !("totpURI" in data)) {
			setMessage("Your password was not accepted. Check it and try again.")
			return
		}
		const secret = new URL(data.totpURI).searchParams.get("secret") ?? ""
		setEnrolment({ secret, totpURI: data.totpURI, backupCodes: data.backupCodes })
	}

	async function confirm(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault()
		setPending(true)
		setMessage(null)
		const result = await authClient.twoFactor.verifyTotp({ code: code.trim() })
		setPending(false)
		if (result.error) {
			setMessage(messageFor(result.error))
			setCode("")
			return
		}
		router.push("/")
		router.refresh()
	}

	if (!enrolment) {
		return (
			<Card className="mx-auto w-full max-w-md">
				<CardHeader>
					<div className="bg-primary/10 text-primary flex size-10 items-center justify-center rounded-lg">
						<HugeiconsIcon icon={SmartPhone01Icon} strokeWidth={2} />
					</div>
					<p className="text-muted-foreground text-xs">Step 1 of 2</p>
					<h1 className="text-2xl font-semibold">Set up two-step sign-in</h1>
					<CardDescription>
						Staff accounts need an authenticator app. Confirm your password to start.
					</CardDescription>
				</CardHeader>
				<CardContent>
					<form onSubmit={start} className="flex flex-col gap-4" noValidate>
						<Field>
							<FieldLabel htmlFor="mfa-password">Password</FieldLabel>
							<Input
								id="mfa-password"
								name="password"
								type="password"
								autoComplete="current-password"
								required
								value={password}
								onChange={e => setPassword(e.target.value)}
							/>
						</Field>
						{message ? (
							<p role="alert" className="text-destructive text-sm">
								{message}
							</p>
						) : null}
						<Button type="submit" disabled={pending || password === ""}>
							{pending ? "Starting..." : "Continue"}
						</Button>
					</form>
				</CardContent>
			</Card>
		)
	}

	return (
		<Card className="mx-auto w-full max-w-md">
			<CardHeader>
				<div className="bg-primary/10 text-primary flex size-10 items-center justify-center rounded-lg">
					<HugeiconsIcon icon={SmartPhone01Icon} strokeWidth={2} />
				</div>
				<p className="text-muted-foreground text-xs">Step 2 of 2</p>
				<h1 className="text-2xl font-semibold">Add to your authenticator app</h1>
				<CardDescription>
					Finish in three short steps. Two-step sign-in is not on until the last one.
				</CardDescription>
			</CardHeader>
			<CardContent>
				<form onSubmit={confirm} className="flex flex-col gap-6" noValidate>
					<section aria-labelledby="scan-heading" className="flex flex-col gap-2">
						<h2 id="scan-heading" className="text-base font-medium">
							1. Scan the QR code
						</h2>
						<p className="text-muted-foreground text-sm">
							Open your authenticator app, add a new account and scan this code.
						</p>
						<div className="mx-auto rounded-lg border bg-white p-3">
							<QRCodeSVG value={enrolment.totpURI} size={176} title="Authenticator setup QR code" />
						</div>
						<p className="text-muted-foreground text-xs">
							Can&apos;t scan? Enter this setup key instead:
						</p>
						<div className="bg-muted flex items-center justify-between gap-2 rounded-lg p-2 pl-3">
							<code className="font-mono text-sm break-all">
								{enrolment.secret.match(/.{1,4}/g)?.join(" ") ?? enrolment.secret}
							</code>
							<Button
								type="button"
								variant="outline"
								size="sm"
								onClick={() => copy(enrolment.secret, "Setup key")}
							>
								<HugeiconsIcon icon={Copy01Icon} strokeWidth={2} data-icon="inline-start" />
								Copy
							</Button>
						</div>
					</section>
					<section aria-labelledby="recovery-heading" className="flex flex-col gap-2">
						<h2 id="recovery-heading" className="text-base font-medium">
							2. Save your recovery codes
						</h2>
						<Alert role="note">
							<HugeiconsIcon icon={Key01Icon} strokeWidth={2} />
							<AlertDescription>
								Each code works once and is not shown again. Keep them somewhere safe.
							</AlertDescription>
						</Alert>
						<ul className="bg-muted grid grid-cols-2 gap-1 rounded-lg p-3 font-mono text-sm">
							{enrolment.backupCodes.map(c => (
								<li key={c}>{c}</li>
							))}
						</ul>
						<Button
							type="button"
							variant="outline"
							size="sm"
							className="self-start"
							onClick={() => copy(enrolment.backupCodes.join("\n"), "Recovery codes")}
						>
							<HugeiconsIcon icon={Copy01Icon} strokeWidth={2} data-icon="inline-start" />
							Copy all codes
						</Button>
						<Field orientation="horizontal">
							<Checkbox
								id="mfa-saved"
								checked={saved}
								onCheckedChange={value => setSaved(value === true)}
							/>
							<FieldLabel htmlFor="mfa-saved" className="font-normal">
								I have saved my recovery codes
							</FieldLabel>
						</Field>
					</section>
					<section aria-labelledby="confirm-heading" className="flex flex-col gap-2">
						<h2 id="confirm-heading" className="text-base font-medium">
							3. Confirm the app works
						</h2>
						<Field>
							<FieldLabel htmlFor="mfa-confirm-code" className="text-muted-foreground font-normal">
								Code from the app
							</FieldLabel>
							<InputOTP
								id="mfa-confirm-code"
								name="code"
								containerClassName="w-full justify-center"
								maxLength={6}
								inputMode="numeric"
								autoComplete="one-time-code"
								required
								value={code}
								onChange={setCode}
								aria-invalid={message ? true : undefined}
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
						</Field>
					</section>
					{message ? (
						<p role="alert" className="text-destructive text-sm">
							{message}
						</p>
					) : null}
					<Button type="submit" disabled={pending || !saved || code.trim().length < 6}>
						{pending ? "Checking..." : "Turn on two-step sign-in"}
					</Button>
				</form>
			</CardContent>
		</Card>
	)
}
