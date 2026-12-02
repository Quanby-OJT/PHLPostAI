"use client"

import { useState } from "react"
import { Settings02Icon } from "@hugeicons/core-free-icons"

import type { HandoffConnector, HandoffDelivery } from "@repo/contracts"

import { PageHeader } from "@/core/components/page-header"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/core/components/ui/card"
import { Field, FieldDescription, FieldLabel } from "@/core/components/ui/field"
import { Input } from "@/core/components/ui/input"
import {
	useHelpdeskConnectorsQuery,
	useSaveHelpdeskConnectorMutation,
	useTestHelpdeskConnectorMutation,
} from "@/features/helpdesk-connectors/api/helpdesk-connectors.hooks"

export function HelpdeskConnectorsView() {
	const query = useHelpdeskConnectorsQuery()
	return (
		<section className="flex w-full max-w-5xl flex-col gap-6 p-4 md:p-6">
			<PageHeader
				icon={Settings02Icon}
				title="Helpdesk Connectors"
				description="Send new escalations to a signed webhook or email destination. Transcripts stay behind staff sign-in and are linked, never attached."
			/>
			{query.isPending ? <p className="text-muted-foreground text-sm">Loading...</p> : null}
			{query.isError ? (
				<p className="text-destructive text-sm" role="alert">
					{query.error.message}
				</p>
			) : null}
			{query.data ? (
				<>
					<div className="grid gap-4 lg:grid-cols-2">
						{query.data.connectors.map(connector => (
							<ConnectorForm key={connector.code} connector={connector} />
						))}
					</div>
					<Card>
						<CardHeader>
							<CardTitle>Recent deliveries</CardTitle>
						</CardHeader>
						<CardContent>
							{query.data.recentDeliveries.length ? (
								<ul className="divide-y">
									{query.data.recentDeliveries.map(delivery => (
										<DeliveryRow key={delivery.id} delivery={delivery} />
									))}
								</ul>
							) : (
								<p className="text-muted-foreground text-sm">No helpdesk deliveries yet.</p>
							)}
						</CardContent>
					</Card>
				</>
			) : null}
		</section>
	)
}

function ConnectorForm({ connector }: { connector: HandoffConnector }) {
	const save = useSaveHelpdeskConnectorMutation()
	const test = useTestHelpdeskConnectorMutation()
	const [enabled, setEnabled] = useState(connector.enabled)
	const [url, setUrl] = useState(connector.kind === "webhook" ? connector.url : "")
	const [secretRef, setSecretRef] = useState(
		connector.kind === "webhook" ? connector.secretRef : "PHLPOST_ESCALATION_WEBHOOK_SECRET"
	)
	const [to, setTo] = useState(connector.kind === "email" ? connector.to : "")
	const [saved, setSaved] = useState(false)
	const [formError, setFormError] = useState<string | null>(null)

	async function submit(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault()
		setSaved(false)
		setFormError(null)
		try {
			const body = connector.kind === "webhook" ? { enabled, url, secretRef } : { enabled, to }
			await save.mutateAsync({ code: connector.code, body })
			setSaved(true)
		} catch (error) {
			setFormError(error instanceof Error ? error.message : "Could not save connector")
		}
	}

	return (
		<Card>
			<CardHeader className="flex flex-row items-center justify-between gap-3">
				<CardTitle>{connector.kind === "webhook" ? "Signed webhook" : "Email"}</CardTitle>
				<Badge variant={connector.enabled ? "default" : "outline"}>
					{connector.enabled ? "Enabled" : "Disabled"}
				</Badge>
			</CardHeader>
			<CardContent>
				<form className="flex flex-col gap-4" onSubmit={submit}>
					<label className="flex items-center gap-2 text-sm">
						<input
							type="checkbox"
							checked={enabled}
							onChange={event => setEnabled(event.target.checked)}
							disabled={save.isPending}
						/>
						Enable this destination for new escalations
					</label>
					{connector.kind === "webhook" ? (
						<>
							<Field>
								<FieldLabel htmlFor="helpdesk-webhook-url">HTTPS endpoint URL</FieldLabel>
								<Input
									id="helpdesk-webhook-url"
									type="url"
									required
									value={url}
									onChange={event => setUrl(event.target.value)}
									placeholder="https://helpdesk.example.com/webhooks"
								/>
							</Field>
							<Field>
								<FieldLabel htmlFor="helpdesk-webhook-secret-ref">
									Webhook secret reference
								</FieldLabel>
								<Input
									id="helpdesk-webhook-secret-ref"
									required
									value={secretRef}
									onChange={event => setSecretRef(event.target.value)}
								/>
								<FieldDescription>
									Set the secret value in the backend secret store under this environment variable
									name. The secret is never entered into or shown in this screen.
								</FieldDescription>
							</Field>
						</>
					) : (
						<Field>
							<FieldLabel htmlFor="helpdesk-email-to">Destination email</FieldLabel>
							<Input
								id="helpdesk-email-to"
								type="email"
								required
								value={to}
								onChange={event => setTo(event.target.value)}
								placeholder="support@example.com"
							/>
						</Field>
					)}
					{formError ? (
						<p className="text-destructive text-sm" role="alert">
							{formError}
						</p>
					) : null}
					{saved ? (
						<p className="text-sm" role="status">
							Connector saved.
						</p>
					) : null}
					{test.data ? (
						<p className="text-sm" role="status">
							{test.data.message}{" "}
							{test.data.statusCode === null
								? ""
								: `(${connector.kind === "webhook" ? "HTTP" : "SMTP"} ${test.data.statusCode})`}
						</p>
					) : null}
					{test.isError ? (
						<p className="text-destructive text-sm" role="alert">
							{test.error.message}
						</p>
					) : null}
					<div className="flex flex-wrap justify-end gap-2">
						<Button
							type="button"
							variant="outline"
							disabled={test.isPending || !enabled}
							onClick={() => test.mutate(connector.code)}
						>
							{test.isPending ? "Testing..." : "Send test"}
						</Button>
						<Button type="submit" disabled={save.isPending}>
							{save.isPending ? "Saving..." : "Save connector"}
						</Button>
					</div>
				</form>
			</CardContent>
		</Card>
	)
}

function DeliveryRow({ delivery }: { delivery: HandoffDelivery }) {
	return (
		<li className="flex flex-wrap items-start justify-between gap-3 py-3 text-sm">
			<div className="min-w-0">
				<p className="font-medium">
					{delivery.connectorCode} · {delivery.reason}
				</p>
				<p className="text-muted-foreground">
					Escalation {delivery.escalationId} · {delivery.escalationStatus} · {delivery.attempts}{" "}
					attempt(s) · {new Date(delivery.updatedAt).toLocaleString()}
				</p>
				{delivery.externalRef ? (
					<p className="text-muted-foreground">External reference: {delivery.externalRef}</p>
				) : null}
				{delivery.lastError ? <p className="text-destructive">{delivery.lastError}</p> : null}
			</div>
			<Badge variant={delivery.status === "failed" ? "destructive" : "outline"}>
				{delivery.status}
			</Badge>
		</li>
	)
}
