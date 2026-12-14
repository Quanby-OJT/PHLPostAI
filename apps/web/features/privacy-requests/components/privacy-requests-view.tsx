"use client"

import { useState } from "react"
import {
	CheckmarkCircle02Icon,
	Delete02Icon,
	Download04Icon,
	FolderLibraryIcon,
	Search01Icon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import type { PrivacyRequest, PrivacyRequestResult } from "@repo/contracts"

import { PageHeader } from "@/core/components/page-header"
import { Alert, AlertDescription } from "@/core/components/ui/alert"
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@/core/components/ui/alert-dialog"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@/core/components/ui/card"
import {
	Empty,
	EmptyDescription,
	EmptyHeader,
	EmptyMedia,
	EmptyTitle,
} from "@/core/components/ui/empty"
import { Field, FieldLabel } from "@/core/components/ui/field"
import { Input } from "@/core/components/ui/input"
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/core/components/ui/table"
import {
	useCreatePrivacyRequest,
	useFulfilAccessRequest,
	useFulfilDeletionRequest,
	useLookupReference,
	usePrivacyRequests,
} from "@/features/privacy-requests/api/privacy-requests.hooks"
import {
	describeResult,
	KIND_LABELS,
	resultChips,
	STATUS_LABELS,
} from "@/features/privacy-requests/lib/summary"

const NO_DATA = "No data was found for this reference."

function formatWhen(value: Date | string | null): string {
	if (value === null) return "—"
	return new Date(value).toLocaleString("en-PH", { timeZone: "Asia/Manila" })
}

function formatDayTime(value: Date | string): { day: string; time: string } {
	const date = new Date(value)
	return {
		day: date.toLocaleDateString("en-US", {
			timeZone: "Asia/Manila",
			month: "short",
			day: "numeric",
		}),
		time: date.toLocaleTimeString("en-US", {
			timeZone: "Asia/Manila",
			hour: "numeric",
			minute: "2-digit",
		}),
	}
}

function KindBadge({ kind }: Readonly<{ kind: PrivacyRequest["kind"] }>) {
	return kind === "delete" ? (
		<Badge variant="outline" className="gap-1 border-red-200 bg-red-50 text-red-700">
			<HugeiconsIcon icon={Delete02Icon} strokeWidth={2} data-icon="inline-start" />
			{KIND_LABELS[kind]}
		</Badge>
	) : (
		<Badge variant="outline" className="gap-1">
			<HugeiconsIcon icon={Download04Icon} strokeWidth={2} data-icon="inline-start" />
			{KIND_LABELS[kind]}
		</Badge>
	)
}

function StatusBadge({ request }: Readonly<{ request: PrivacyRequest }>) {
	const tone =
		request.status === "fulfilled"
			? "border-green-200 bg-green-50 text-green-700"
			: request.status === "received"
				? "border-amber-200 bg-amber-50 text-amber-800"
				: "border-red-200 bg-red-50 text-red-700"
	const dot =
		request.status === "fulfilled"
			? "bg-green-600"
			: request.status === "received"
				? "bg-amber-500"
				: "bg-red-600"
	return (
		<div className="flex flex-col gap-1">
			<Badge variant="outline" className={`w-fit gap-1.5 ${tone}`}>
				<span aria-hidden="true" className={`size-1.5 rounded-full ${dot}`} />
				{STATUS_LABELS[request.status]}
			</Badge>
			{request.fulfilledAt ? (
				<span className="text-muted-foreground text-xs">
					{formatDayTime(request.fulfilledAt).day}, {formatDayTime(request.fulfilledAt).time}
				</span>
			) : null}
		</div>
	)
}

function NoAccess() {
	return (
		<section className="flex w-full max-w-6xl flex-col gap-6">
			<PageHeader
				icon={FolderLibraryIcon}
				title="Privacy requests"
				description="Answer access and deletion requests for customers."
			/>
			<Empty className="border">
				<EmptyHeader>
					<EmptyMedia variant="icon">
						<HugeiconsIcon icon={FolderLibraryIcon} />
					</EmptyMedia>
					<EmptyTitle>You don’t have access to privacy requests</EmptyTitle>
					<EmptyDescription>
						Ask an administrator for the privacy.requests.manage permission.
					</EmptyDescription>
				</EmptyHeader>
			</Empty>
		</section>
	)
}

/**
 * Access and deletion requests (ADM-7). Staff check a customer's Session Reference, record
 * the request, and fulfil it. Every action is audited on the server.
 */
export function PrivacyRequestsView({ canManage }: { canManage: boolean }) {
	const [reference, setReference] = useState("")
	const [lookup, setLookup] = useState<{ reference: string; found: boolean } | null>(null)
	const [notice, setNotice] = useState<string | null>(null)
	const [error, setError] = useState<string | null>(null)
	const [confirming, setConfirming] = useState<PrivacyRequest | null>(null)
	const [receipt, setReceipt] = useState<PrivacyRequestResult | null>(null)

	const list = usePrivacyRequests(canManage)
	const lookupMutation = useLookupReference()
	const createMutation = useCreatePrivacyRequest()
	const accessMutation = useFulfilAccessRequest()
	const deletionMutation = useFulfilDeletionRequest()

	if (!canManage) return <NoAccess />

	const checkReference = async () => {
		setError(null)
		setNotice(null)
		try {
			const result = await lookupMutation.mutateAsync(reference)
			setLookup({ reference, found: result.found })
		} catch (caught) {
			setLookup(null)
			setError(caught instanceof Error ? caught.message : "The reference could not be checked.")
		}
	}

	const record = async (kind: "access" | "delete") => {
		setError(null)
		setNotice(null)
		try {
			const request = await createMutation.mutateAsync({ kind, reference })
			setNotice(`${KIND_LABELS[request.kind]} request recorded.`)
		} catch (caught) {
			setError(caught instanceof Error ? caught.message : "The request could not be recorded.")
		}
	}

	const fulfilAccess = async (request: PrivacyRequest) => {
		setError(null)
		setNotice(null)
		try {
			await accessMutation.mutateAsync(request)
			setNotice("The file was downloaded and the request is fulfilled.")
		} catch (caught) {
			setError(caught instanceof Error ? caught.message : "The file could not be produced.")
		}
	}

	const fulfilDeletion = async (request: PrivacyRequest) => {
		setConfirming(null)
		setError(null)
		setNotice(null)
		setReceipt(null)
		try {
			const result = await deletionMutation.mutateAsync(request)
			setReceipt(result.result)
			setNotice(`Deletion run: ${describeResult(result.result)}.`)
		} catch (caught) {
			setError(caught instanceof Error ? caught.message : "The deletion could not be run.")
		}
	}

	const renderActions = (request: PrivacyRequest) => (
		<>
			{request.status === "received" && request.kind === "access" ? (
				<Button size="sm" onClick={() => fulfilAccess(request)} disabled={accessMutation.isPending}>
					Download file
				</Button>
			) : null}
			{request.status === "received" && request.kind === "delete" ? (
				<Button
					size="sm"
					variant="destructive"
					onClick={() => setConfirming(request)}
					disabled={deletionMutation.isPending}
				>
					Anonymize now
				</Button>
			) : null}
		</>
	)

	const requests = list.data?.requests ?? []

	return (
		<section className="flex w-full max-w-6xl flex-col gap-6">
			<PageHeader
				icon={FolderLibraryIcon}
				title="Privacy requests"
				description="Customers are anonymous. The Session Reference they show is the only way to find their data."
			/>

			<Card>
				<CardHeader>
					<CardTitle>Find a customer&apos;s data</CardTitle>
					<CardDescription>
						Ask the customer for the reference shown in their &quot;My data&quot; panel.
					</CardDescription>
				</CardHeader>
				<CardContent className="flex flex-col gap-3">
					<Field>
						<FieldLabel htmlFor="privacy-reference">Session Reference</FieldLabel>
						<div className="flex flex-wrap gap-2">
							<Input
								id="privacy-reference"
								className="max-w-xs font-mono"
								placeholder="XXXX-XXXX-XXXX"
								value={reference}
								onChange={event => {
									setReference(event.target.value)
									setLookup(null)
								}}
							/>
							<Button
								type="button"
								variant="outline"
								onClick={checkReference}
								disabled={reference.trim() === "" || lookupMutation.isPending}
							>
								<HugeiconsIcon icon={Search01Icon} strokeWidth={2} data-icon="inline-start" />
								Check reference
							</Button>
						</div>
					</Field>

					{lookup !== null && !lookup.found ? (
						<Alert role="status">
							<AlertDescription>{NO_DATA}</AlertDescription>
						</Alert>
					) : null}
					{lookup?.found ? (
						<div className="flex flex-wrap items-center gap-2">
							<p className="flex items-center gap-1.5 text-sm">
								<HugeiconsIcon
									icon={CheckmarkCircle02Icon}
									strokeWidth={2}
									className="size-4 text-green-600"
								/>
								Data found for this reference.
							</p>
							<Button
								type="button"
								onClick={() => record("access")}
								disabled={createMutation.isPending}
							>
								<HugeiconsIcon icon={Download04Icon} strokeWidth={2} data-icon="inline-start" />
								Record access request
							</Button>
							<Button
								type="button"
								variant="destructive"
								onClick={() => record("delete")}
								disabled={createMutation.isPending}
							>
								<HugeiconsIcon icon={Delete02Icon} strokeWidth={2} data-icon="inline-start" />
								Record deletion request
							</Button>
						</div>
					) : null}

					{notice ? (
						<p role="status" className="text-sm">
							{notice}
						</p>
					) : null}
					{error ? (
						<p role="alert" className="text-destructive text-sm">
							{error}
						</p>
					) : null}
				</CardContent>
			</Card>

			{receipt ? (
				<div
					className="flex flex-col gap-3 rounded-lg border border-green-200 bg-green-50 p-3"
					aria-label="Deletion receipt"
				>
					<p className="flex items-center gap-2 text-sm font-medium text-green-800">
						<HugeiconsIcon icon={CheckmarkCircle02Icon} strokeWidth={2} className="size-4" />
						Deletion run. The request is fulfilled.
					</p>
					<div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
						{(
							[
								["conversations unlinked", receipt.conversations, false],
								["scam submissions anonymized", receipt.scamSubmissions, false],
								["contacts cleared", receipt.escalationContacts, false],
								["open, left in place", receipt.openConversations, true],
								["on legal hold, left in place", receipt.heldConversations, true],
							] as const
						).map(([label, value, warn]) => (
							<div
								key={label}
								className={`rounded-lg border p-3 ${warn && value > 0 ? "border-amber-300 bg-amber-50 text-amber-900" : "bg-background"}`}
							>
								<div className="text-2xl font-semibold tabular-nums">{value}</div>
								<div className="text-xs opacity-80">{label}</div>
							</div>
						))}
					</div>
				</div>
			) : null}

			<div className="flex flex-wrap items-baseline justify-between gap-2">
				<h2 className="font-medium">Requests</h2>
				<span className="text-muted-foreground text-xs">Newest first</span>
			</div>

			{requests.length === 0 ? (
				<Empty className="border">
					<EmptyHeader>
						<EmptyTitle>No privacy requests yet</EmptyTitle>
						<EmptyDescription>Recorded requests appear here, newest first.</EmptyDescription>
					</EmptyHeader>
				</Empty>
			) : (
				<>
					<div className="hidden rounded-lg border md:block">
						<Table>
							<TableHeader>
								<TableRow>
									<TableHead>Received</TableHead>
									<TableHead>Kind</TableHead>
									<TableHead>Status</TableHead>
									<TableHead>Result</TableHead>
									<TableHead className="text-right">Actions</TableHead>
								</TableRow>
							</TableHeader>
							<TableBody>
								{requests.map(request => (
									<TableRow key={request.id}>
										<TableCell className="whitespace-nowrap">
											<div className="font-medium">{formatDayTime(request.createdAt).day}</div>
											<div className="text-muted-foreground text-xs">
												{formatDayTime(request.createdAt).time}
											</div>
										</TableCell>
										<TableCell>
											<KindBadge kind={request.kind} />
										</TableCell>
										<TableCell>
											<StatusBadge request={request} />
										</TableCell>
										<TableCell className="max-w-md text-xs">
											<div className="flex flex-wrap gap-1">
												{request.result === null ? (
													<span className="text-muted-foreground">—</span>
												) : (
													resultChips(request.result, request.kind).map(chip => (
														<Badge
															key={chip.label}
															variant="outline"
															className={
																chip.tone === "warn"
																	? "border-amber-500/50 bg-amber-50 text-amber-900"
																	: ""
															}
														>
															{chip.label}
														</Badge>
													))
												)}
											</div>
										</TableCell>
										<TableCell className="text-right">{renderActions(request)}</TableCell>
									</TableRow>
								))}
							</TableBody>
						</Table>
					</div>
					<ul className="flex flex-col gap-2 md:hidden">
						{requests.map(request => (
							<li key={request.id} className="flex flex-col gap-2 rounded-lg border p-3">
								<div className="flex items-center justify-between gap-2">
									<span className="text-sm font-medium">{KIND_LABELS[request.kind]}</span>
									<Badge variant="outline">{STATUS_LABELS[request.status]}</Badge>
								</div>
								<p className="text-muted-foreground text-xs">
									Received {formatWhen(request.createdAt)}
								</p>
								<p className="text-xs">{describeResult(request.result, request.kind)}</p>
								<div className="flex justify-end">{renderActions(request)}</div>
							</li>
						))}
					</ul>
				</>
			)}

			<AlertDialog open={confirming !== null} onOpenChange={open => !open && setConfirming(null)}>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>Anonymize this customer&apos;s data now?</AlertDialogTitle>
						<AlertDialogDescription>
							Closed conversations are unlinked from the reference, scam submissions are anonymized
							and contacts are cleared. Open conversations and conversations on legal hold are left
							in place. This cannot be undone.
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel>Cancel</AlertDialogCancel>
						<AlertDialogAction
							variant="destructive"
							onClick={() => confirming && void fulfilDeletion(confirming)}
						>
							Anonymize now
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</section>
	)
}
