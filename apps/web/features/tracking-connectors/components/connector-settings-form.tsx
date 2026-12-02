"use client"

import { useState } from "react"

import {
	UpdateTrackingConnectorSettingsRequestSchema,
	type TrackingConnectorSettings,
} from "@repo/contracts"

import { Button } from "@/core/components/ui/button"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/core/components/ui/field"
import { Input } from "@/core/components/ui/input"
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/core/components/ui/select"
import { useUpdateConnectorSettingsMutation } from "@/features/tracking-connectors/api/connectors.hooks"

type FieldName = keyof TrackingConnectorSettings
type FieldErrors = Partial<Record<FieldName, string>>

interface ConnectorSettingsFormProps {
	settings: TrackingConnectorSettings
	connectorCodes: string[]
}

export function ConnectorSettingsForm({ settings, connectorCodes }: ConnectorSettingsFormProps) {
	const [activeConnector, setActiveConnector] = useState(settings.activeConnector)
	const [timeoutMs, setTimeoutMs] = useState(String(settings.timeoutMs))
	const [credentialsRef, setCredentialsRef] = useState(settings.credentialsRef ?? "")
	const [breakerWaitSeconds, setBreakerWaitSeconds] = useState(String(settings.breakerWaitSeconds))
	const [cacheSeconds, setCacheSeconds] = useState(String(settings.cacheSeconds))
	const [errors, setErrors] = useState<FieldErrors>({})
	const [formError, setFormError] = useState<string | null>(null)
	const [saved, setSaved] = useState(false)
	const update = useUpdateConnectorSettingsMutation()

	async function handleSubmit(event: React.FormEvent) {
		event.preventDefault()
		setFormError(null)
		setSaved(false)
		const parsed = UpdateTrackingConnectorSettingsRequestSchema.safeParse({
			activeConnector,
			timeoutMs: Number(timeoutMs),
			credentialsRef,
			breakerWaitSeconds: Number(breakerWaitSeconds),
			cacheSeconds: Number(cacheSeconds),
		})
		if (!parsed.success) {
			const next: FieldErrors = {}
			for (const issue of parsed.error.issues) {
				const key = issue.path[0] as FieldName
				next[key] ??= issue.message
			}
			setErrors(next)
			return
		}
		setErrors({})
		try {
			await update.mutateAsync(parsed.data)
			setSaved(true)
		} catch (error) {
			setFormError(error instanceof Error ? error.message : "Something went wrong")
		}
	}

	const numberField = (
		id: FieldName,
		label: string,
		value: string,
		onChange: (value: string) => void,
		description: string
	) => (
		<Field data-invalid={Boolean(errors[id])} className="w-56">
			<FieldLabel htmlFor={`tc-${id}`}>{label}</FieldLabel>
			<Input
				id={`tc-${id}`}
				type="number"
				inputMode="numeric"
				value={value}
				onChange={e => onChange(e.target.value)}
				aria-invalid={Boolean(errors[id])}
				disabled={update.isPending}
			/>
			<FieldDescription>{description}</FieldDescription>
			{errors[id] ? <FieldError>{errors[id]}</FieldError> : null}
		</Field>
	)

	return (
		<form className="flex flex-col gap-5" onSubmit={handleSubmit} noValidate>
			<div className="flex flex-wrap gap-4">
				<Field className="w-56">
					<FieldLabel htmlFor="tc-activeConnector">Active connector</FieldLabel>
					<Select
						value={activeConnector}
						onValueChange={value => value && setActiveConnector(String(value))}
						disabled={update.isPending}
					>
						<SelectTrigger id="tc-activeConnector">
							<SelectValue>{activeConnector}</SelectValue>
						</SelectTrigger>
						<SelectContent>
							{connectorCodes.map(code => (
								<SelectItem key={code} value={code}>
									{code}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				</Field>
				{numberField("timeoutMs", "Timeout (ms)", timeoutMs, setTimeoutMs, "500 to 30000")}
			</div>

			<Field data-invalid={Boolean(errors.credentialsRef)}>
				<FieldLabel htmlFor="tc-credentialsRef">Credentials reference (optional)</FieldLabel>
				<Input
					id="tc-credentialsRef"
					value={credentialsRef}
					onChange={e => setCredentialsRef(e.target.value)}
					placeholder="TRACKING_PHLPOST_API_KEY"
					aria-invalid={Boolean(errors.credentialsRef)}
					disabled={update.isPending}
				/>
				<FieldDescription>
					The name of the secret in the secret store. The secret itself is never entered or shown
					here.
				</FieldDescription>
				{errors.credentialsRef ? <FieldError>{errors.credentialsRef}</FieldError> : null}
			</Field>

			<div className="flex flex-wrap gap-4">
				{numberField(
					"breakerWaitSeconds",
					"Wait before a trial (s)",
					breakerWaitSeconds,
					setBreakerWaitSeconds,
					"10 to 3600"
				)}
				{numberField(
					"cacheSeconds",
					"Cache results for (s)",
					cacheSeconds,
					setCacheSeconds,
					"0 to 300; 0 turns caching off"
				)}
			</div>

			{formError ? (
				<p className="text-destructive text-sm" role="alert">
					{formError}
				</p>
			) : null}
			{saved ? (
				<p className="text-sm" role="status">
					Saved. The next lookup uses these settings.
				</p>
			) : null}

			<div className="flex justify-end">
				<Button type="submit" disabled={update.isPending}>
					{update.isPending ? "Saving..." : "Save settings"}
				</Button>
			</div>
		</form>
	)
}
