"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import {
	AlertCircleIcon,
	Copy01Icon,
	Download04Icon,
	InformationCircleIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { Alert, AlertDescription, AlertTitle } from "@/core/components/ui/alert"
import { Button } from "@/core/components/ui/button"
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/core/components/ui/dialog"
import {
	Drawer,
	DrawerContent,
	DrawerDescription,
	DrawerFooter,
	DrawerHeader,
	DrawerTitle,
} from "@/core/components/ui/drawer"
import { Skeleton } from "@/core/components/ui/skeleton"
import { useIsMobile } from "@/core/hooks/use-mobile"
import { ApiError } from "@/core/lib/api-error"

import { downloadMyData, issueSessionReference } from "../api/privacy.client"

/** The error alert is tinted so a failure reads as one at a glance (approved preview). */
const ERROR_ALERT_CLASS = "border-destructive/30 bg-destructive/5"

/** A reference already issued in this visit, so reopening the panel does not issue another. */
export interface IssuedReference {
	token: string
	reference: string
}

interface MyDataPanelProps {
	/** Returns the open session's token, opening one if needed. */
	getSessionToken: () => Promise<string>
	/**
	 * Opens a brand-new session. Used once when the stored session is no longer known to the
	 * server, for example after its data was anonymized by a privacy request.
	 */
	refreshSessionToken?: () => Promise<string>
	onClose: () => void
	/** The reference issued earlier in this visit for the same session, if any. */
	cachedReference?: IssuedReference | null
	/** Called once a new reference has been issued, so the host can keep it for the next open. */
	onReferenceIssued?: (issued: IssuedReference) => void
}

/**
 * "My data" (ADM-7). Shows the customer a Session Reference and lets them download their
 * own conversations. Customers are anonymous, so the reference is the only way staff can
 * find their data. A new reference is issued the first time the panel opens in a visit (it
 * replaces the previous one). Opening it again in the same visit shows the same reference:
 * issuing is limited per session, so asking again on every open ends in a 429.
 *
 * It opens as a dialog on desktop and a bottom drawer on mobile, so it never pushes the chat
 * down. The host mounts it only while open; closing it (X, Escape, outside click, or the
 * Close button on mobile) calls `onClose`.
 */
export function MyDataPanel({
	getSessionToken,
	refreshSessionToken,
	onClose,
	cachedReference,
	onReferenceIssued,
}: MyDataPanelProps) {
	const isMobile = useIsMobile()
	const [reference, setReference] = useState<string | null>(null)
	// Why the reference could not be issued (shown where the reference would be).
	const [referenceError, setReferenceError] = useState<string | null>(null)
	// A failed copy or download (shown above the download button).
	const [actionError, setActionError] = useState<string | null>(null)
	const [busy, setBusy] = useState(false)
	const [copied, setCopied] = useState(false)
	const requested = useRef(false)

	/** Runs a session call; a 401 means the stored session is gone, so retry once on a new one. */
	const withSession = useCallback(
		async <T,>(run: (token: string) => Promise<T>): Promise<{ token: string; value: T }> => {
			const token = await getSessionToken()
			try {
				return { token, value: await run(token) }
			} catch (caught) {
				if (!(caught instanceof ApiError) || caught.status !== 401 || !refreshSessionToken) {
					throw caught
				}
				const fresh = await refreshSessionToken()
				return { token: fresh, value: await run(fresh) }
			}
		},
		[getSessionToken, refreshSessionToken]
	)

	useEffect(() => {
		if (requested.current) return
		requested.current = true
		void (async () => {
			try {
				const token = await getSessionToken()
				if (cachedReference && cachedReference.token === token) {
					setReference(cachedReference.reference)
					return
				}
				const issued = await withSession(current => issueSessionReference(current))
				onReferenceIssued?.({ token: issued.token, reference: issued.value.reference })
				setReference(issued.value.reference)
			} catch (caught) {
				setReferenceError(
					caught instanceof ApiError
						? caught.message
						: "Your reference could not be created. Try again."
				)
			}
		})()
	}, [getSessionToken, withSession, cachedReference, onReferenceIssued])

	const copyReference = async () => {
		if (!reference) return
		try {
			await navigator.clipboard.writeText(reference)
			setCopied(true)
			window.setTimeout(() => setCopied(false), 2000)
		} catch {
			setActionError("Could not copy the reference. Select it and copy it instead.")
		}
	}

	const download = async () => {
		setBusy(true)
		setActionError(null)
		try {
			await withSession(current => downloadMyData(current))
		} catch (caught) {
			setActionError(
				caught instanceof ApiError ? caught.message : "Your conversations could not be downloaded."
			)
		} finally {
			setBusy(false)
		}
	}

	const intro =
		"Chats are anonymous: we do not ask for your name, email, or phone. If you ask for a person, you may leave a contact so an agent can reach you. This reference is the only way to find your conversations."

	const body = (
		<div className="flex flex-col gap-4">
			<div className="flex flex-col gap-1.5">
				<span className="text-muted-foreground text-xs">Your reference</span>
				{reference ? (
					<div className="bg-muted flex items-center justify-between gap-2 rounded-lg p-2 pl-3">
						<code className="font-mono text-xl font-semibold tracking-wide">{reference}</code>
						<Button
							type="button"
							variant="outline"
							size="icon-sm"
							aria-label="Copy reference"
							onClick={() => void copyReference()}
						>
							<HugeiconsIcon icon={Copy01Icon} strokeWidth={2} />
						</Button>
					</div>
				) : referenceError ? (
					<Alert variant="destructive" className={ERROR_ALERT_CLASS}>
						<HugeiconsIcon icon={AlertCircleIcon} strokeWidth={2} />
						<AlertTitle>{referenceError}</AlertTitle>
					</Alert>
				) : (
					<Skeleton className="h-11 w-full" />
				)}
				{copied ? (
					<span role="status" className="text-xs">
						Copied
					</span>
				) : null}
			</div>
			{reference ? (
				<Alert role="note">
					<HugeiconsIcon icon={InformationCircleIcon} strokeWidth={2} />
					<AlertTitle>Keep it safe</AlertTitle>
					<AlertDescription>
						If you reload the page, you get a new reference and the old one stops working.
					</AlertDescription>
				</Alert>
			) : null}
			{actionError ? (
				<Alert variant="destructive" className={ERROR_ALERT_CLASS}>
					<HugeiconsIcon icon={AlertCircleIcon} strokeWidth={2} />
					<AlertTitle>{actionError}</AlertTitle>
				</Alert>
			) : null}
			<Button type="button" onClick={download} disabled={busy} className="w-full">
				<HugeiconsIcon icon={Download04Icon} strokeWidth={2} data-icon="inline-start" />
				Download my conversations
			</Button>
		</div>
	)

	const handleOpenChange = (open: boolean) => {
		if (!open) onClose()
	}

	if (isMobile) {
		return (
			<Drawer open onOpenChange={handleOpenChange}>
				<DrawerContent>
					<DrawerHeader className="text-left group-data-[vaul-drawer-direction=bottom]/drawer-content:text-left">
						<DrawerTitle className="text-lg font-semibold">My data</DrawerTitle>
						<DrawerDescription>{intro}</DrawerDescription>
					</DrawerHeader>
					<div className="px-4">{body}</div>
					<DrawerFooter>
						<Button type="button" variant="outline" onClick={onClose} className="w-full">
							Close
						</Button>
					</DrawerFooter>
				</DrawerContent>
			</Drawer>
		)
	}

	return (
		<Dialog open onOpenChange={handleOpenChange}>
			<DialogContent className="sm:max-w-[480px]">
				<DialogHeader>
					<DialogTitle className="text-lg font-semibold">My data</DialogTitle>
					<DialogDescription>{intro}</DialogDescription>
				</DialogHeader>
				{body}
			</DialogContent>
		</Dialog>
	)
}
