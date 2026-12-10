"use client"

import { useEffect, useRef, useState } from "react"

import { ApiError } from "@/core/lib/api-error"

import { downloadMyData, issueSessionReference } from "../api/privacy.client"

interface MyDataPanelProps {
	/** Returns the open session's token, opening one if needed. */
	getSessionToken: () => Promise<string>
	onClose: () => void
}

/**
 * "My data" (ADM-7). Shows the customer a Session Reference and lets them download their
 * own conversations. Customers are anonymous, so the reference is the only way staff can
 * find their data. The reference is issued once when the panel opens.
 */
export function MyDataPanel({ getSessionToken, onClose }: MyDataPanelProps) {
	const [reference, setReference] = useState<string | null>(null)
	const [error, setError] = useState<string | null>(null)
	const [busy, setBusy] = useState(false)
	const requested = useRef(false)

	useEffect(() => {
		if (requested.current) return
		requested.current = true
		void (async () => {
			try {
				const token = await getSessionToken()
				const issued = await issueSessionReference(token)
				setReference(issued.reference)
			} catch (caught) {
				setError(
					caught instanceof ApiError
						? caught.message
						: "Your reference could not be created. Try again."
				)
			}
		})()
	}, [getSessionToken])

	const download = async () => {
		setBusy(true)
		setError(null)
		try {
			await downloadMyData(await getSessionToken())
		} catch (caught) {
			setError(
				caught instanceof ApiError ? caught.message : "Your conversations could not be downloaded."
			)
		} finally {
			setBusy(false)
		}
	}

	return (
		<section
			aria-labelledby="my-data-title"
			className="bg-muted space-y-3 rounded-lg border p-4 text-sm"
		>
			<div className="flex items-start justify-between gap-3">
				<h2 id="my-data-title" className="text-base font-semibold">
					My data
				</h2>
				<button
					type="button"
					onClick={onClose}
					className="text-primary text-xs underline underline-offset-2"
				>
					Close
				</button>
			</div>
			<p>
				Chats are anonymous: we do not ask for your name, email, or phone. If you ask for a person,
				you may leave a contact so an agent can reach you. This reference is the only way to find
				your conversations. Keep it safe. If you open this panel again, you get a new reference and
				the old one stops working.
			</p>
			{reference ? (
				<p>
					Your reference: <code className="font-mono text-base font-semibold">{reference}</code>
				</p>
			) : null}
			<button
				type="button"
				onClick={download}
				disabled={busy}
				className="bg-primary text-primary-foreground min-h-9 rounded-md px-3 text-sm font-medium disabled:opacity-60"
			>
				Download my conversations
			</button>
			{error ? (
				<p role="alert" className="text-destructive">
					{error}
				</p>
			) : null}
		</section>
	)
}
