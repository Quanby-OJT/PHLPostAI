"use client"

import { useState } from "react"
import { FolderLibraryIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import type { PrivacyRequest } from "@repo/contracts"

import { PageHeader } from "@/core/components/page-header"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import {
	Empty,
	EmptyDescription,
	EmptyHeader,
	EmptyMedia,
	EmptyTitle,
} from "@/core/components/ui/empty"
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
import { describeResult, KIND_LABELS, STATUS_LABELS } from "@/features/privacy-requests/lib/summary"

const NO_DATA = "No data was found for this reference."

function formatWhen(value: Date | string | null): string {
	if (value === null) return "—"
	return new Date(value).toLocaleString("en-PH", { timeZone: "Asia/Manila" })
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
		if (!window.confirm("Anonymize this customer's data now? This cannot be undone.")) return
		setError(null)
		setNotice(null)
		try {
			const receipt = await deletionMutation.mutateAsync(request)
			setNotice(`Deletion run: ${describeResult(receipt.result)}.`)
		} catch (caught) {
			setError(caught instanceof Error ? caught.message : "The deletion could not be run.")
		}
	}

	const requests = list.data?.requests ?? []

	return (
		<section className="flex w-full max-w-6xl flex-col gap-6">
			<PageHeader
				icon={FolderLibraryIcon}
				title="Privacy requests"
				description="Customers are anonymous. The Session Reference they show is the only way to find their data."
			/>

			<div className="flex flex-col gap-3 rounded-md border p-4">
				<label className="text-sm font-medium" htmlFor="privacy-reference">
					Session Reference
				</label>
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
						Check reference
					</Button>
				</div>

				{lookup !== null && !lookup.found ? <p className="text-sm">{NO_DATA}</p> : null}
				{lookup?.found ? (
					<div className="flex flex-wrap items-center gap-2">
						<p className="text-sm">Data found for this reference.</p>
						<Button
							type="button"
							onClick={() => record("access")}
							disabled={createMutation.isPending}
						>
							Record access request
						</Button>
						<Button
							type="button"
							variant="destructive"
							onClick={() => record("delete")}
							disabled={createMutation.isPending}
						>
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
			</div>

			{requests.length === 0 ? (
				<Empty className="border">
					<EmptyHeader>
						<EmptyTitle>No privacy requests yet</EmptyTitle>
						<EmptyDescription>Recorded requests appear here, newest first.</EmptyDescription>
					</EmptyHeader>
				</Empty>
			) : (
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
								<TableCell>{formatWhen(request.createdAt)}</TableCell>
								<TableCell>{KIND_LABELS[request.kind]}</TableCell>
								<TableCell>
									<Badge variant="outline">{STATUS_LABELS[request.status]}</Badge>
								</TableCell>
								<TableCell className="max-w-md text-xs">
									{describeResult(request.result, request.kind)}
								</TableCell>
								<TableCell className="text-right">
									{request.status === "received" && request.kind === "access" ? (
										<Button
											size="sm"
											onClick={() => fulfilAccess(request)}
											disabled={accessMutation.isPending}
										>
											Download file
										</Button>
									) : null}
									{request.status === "received" && request.kind === "delete" ? (
										<Button
											size="sm"
											variant="destructive"
											onClick={() => fulfilDeletion(request)}
											disabled={deletionMutation.isPending}
										>
											Anonymize now
										</Button>
									) : null}
								</TableCell>
							</TableRow>
						))}
					</TableBody>
				</Table>
			)}
		</section>
	)
}
