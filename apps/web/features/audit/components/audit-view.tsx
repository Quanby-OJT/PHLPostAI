"use client"

import { useState, type FormEvent } from "react"
import { CheckmarkBadge01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import type { AuditEntry, AuditSearch } from "@repo/contracts"

import { PageHeader } from "@/core/components/page-header"
import { Button } from "@/core/components/ui/button"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/core/components/ui/empty"
import { Input } from "@/core/components/ui/input"
import { Skeleton } from "@/core/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/core/components/ui/table"
import { exportAudit, isAuditPermissionError, useAuditSearch } from "@/features/audit/api/audit.hooks"
import {
	AUDIT_PAGE_SIZE,
	EMPTY_AUDIT_FILTERS,
	toAuditSearch,
	validateAuditRange,
	type AuditFilterForm,
} from "@/features/audit/lib/audit-filters"

const selectClass =
	"border-input bg-background h-9 w-full rounded-md border px-3 text-sm shadow-xs focus-visible:outline-none focus-visible:ring-2"

function NoAccess() {
	return (
		<section className="flex w-full max-w-6xl flex-col gap-6">
			<PageHeader
				icon={CheckmarkBadge01Icon}
				title="Audit log"
				description="Search who did what and when across the system."
			/>
			<Empty className="border">
				<EmptyHeader>
					<EmptyMedia variant="icon">
						<HugeiconsIcon icon={CheckmarkBadge01Icon} strokeWidth={2} />
					</EmptyMedia>
					<EmptyTitle>You don&apos;t have access to the audit log</EmptyTitle>
					<EmptyDescription>Ask an administrator for the audit.log.view permission.</EmptyDescription>
				</EmptyHeader>
			</Empty>
		</section>
	)
}

function formatWhen(value: Date | string): string {
	return new Date(value).toLocaleString("en-PH", { timeZone: "Asia/Manila" })
}

function ChangeDetail({ entry }: { entry: AuditEntry }) {
	if (entry.before === null && entry.after === null) {
		return <span className="text-muted-foreground">—</span>
	}
	return (
		<details>
			<summary className="cursor-pointer text-sm">View values</summary>
			<div className="mt-2 grid gap-2 text-xs">
				<div>
					<div className="text-muted-foreground">Before</div>
					<pre className="bg-muted overflow-x-auto rounded p-2">{JSON.stringify(entry.before, null, 2) ?? "—"}</pre>
				</div>
				<div>
					<div className="text-muted-foreground">After</div>
					<pre className="bg-muted overflow-x-auto rounded p-2">{JSON.stringify(entry.after, null, 2) ?? "—"}</pre>
				</div>
			</div>
		</details>
	)
}

export function AuditView({ hasAccess, canExport }: { hasAccess: boolean; canExport: boolean }) {
	const [form, setForm] = useState<AuditFilterForm>(EMPTY_AUDIT_FILTERS)
	const [applied, setApplied] = useState<AuditSearch | null>(null)
	const [formError, setFormError] = useState<string | null>(null)
	const [exportError, setExportError] = useState<string | null>(null)
	const [exporting, setExporting] = useState(false)

	const query = useAuditSearch(hasAccess ? applied : null)

	if (!hasAccess) return <NoAccess />

	function update<K extends keyof AuditFilterForm>(key: K, value: AuditFilterForm[K]) {
		setForm(current => ({ ...current, [key]: value }))
	}

	function onSubmit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault()
		const error = validateAuditRange(form)
		setFormError(error)
		if (error) return
		setExportError(null)
		setApplied(toAuditSearch(form, 1))
	}

	function goToPage(page: number) {
		if (!applied) return
		setApplied({ ...applied, page })
	}

	async function onExport(format: "csv" | "json") {
		if (!applied) return
		setExporting(true)
		setExportError(null)
		try {
			await exportAudit({
				actor: applied.actor,
				action: applied.action,
				target: applied.target,
				outcome: applied.outcome,
				from: applied.from,
				to: applied.to,
				format,
			})
		} catch (error) {
			setExportError(error instanceof Error ? error.message : "Export failed.")
		} finally {
			setExporting(false)
		}
	}

	const permissionDenied = query.error && isAuditPermissionError(query.error)
	const data = query.data
	const totalPages = data ? Math.max(1, Math.ceil(data.total / AUDIT_PAGE_SIZE)) : 1

	return (
		<section className="flex w-full max-w-6xl flex-col gap-6">
			<PageHeader
				icon={CheckmarkBadge01Icon}
				title="Audit log"
				description="Search who did what and when. Newest first. Every export is itself recorded."
			/>

			<form onSubmit={onSubmit} className="grid gap-3 md:grid-cols-3" aria-label="Audit filters">
				<label className="grid gap-1 text-sm">
					Actor (user id)
					<Input value={form.actor} onChange={e => update("actor", e.target.value)} />
				</label>
				<label className="grid gap-1 text-sm">
					Action (prefix)
					<Input
						value={form.action}
						placeholder="e.g. users. or rbac.denied"
						onChange={e => update("action", e.target.value)}
					/>
				</label>
				<label className="grid gap-1 text-sm">
					Target (type or id)
					<Input value={form.target} onChange={e => update("target", e.target.value)} />
				</label>
				<label className="grid gap-1 text-sm">
					Outcome
					<select
						className={selectClass}
						value={form.outcome}
						onChange={e => update("outcome", e.target.value as AuditFilterForm["outcome"])}
					>
						<option value="">Any</option>
						<option value="recorded">Recorded</option>
						<option value="denied">Denied or refused</option>
					</select>
				</label>
				<label className="grid gap-1 text-sm">
					From (Manila date)
					<Input type="date" value={form.from} onChange={e => update("from", e.target.value)} />
				</label>
				<label className="grid gap-1 text-sm">
					To (Manila date)
					<Input type="date" value={form.to} onChange={e => update("to", e.target.value)} />
				</label>
				<div className="flex items-end gap-2 md:col-span-3">
					<Button type="submit">Search</Button>
					{formError ? (
						<p role="alert" className="text-destructive text-sm">
							{formError}
						</p>
					) : null}
				</div>
			</form>

			{applied && canExport && data ? (
				<div className="flex items-center gap-2">
					<Button variant="outline" disabled={exporting} onClick={() => onExport("csv")}>
						Export CSV
					</Button>
					<Button variant="outline" disabled={exporting} onClick={() => onExport("json")}>
						Export JSON
					</Button>
					{exportError ? (
						<p role="alert" className="text-destructive text-sm">
							{exportError}
						</p>
					) : null}
				</div>
			) : null}

			{!applied ? (
				<p className="text-muted-foreground text-sm">Apply a filter to search the audit log.</p>
			) : query.isPending ? (
				<Skeleton className="h-40 w-full" />
			) : permissionDenied ? (
				<p role="alert">You don&apos;t have permission to view the audit log.</p>
			) : query.error ? (
				<p role="alert" className="text-destructive">
					{query.error instanceof Error ? query.error.message : "Search failed."}
				</p>
			) : data && data.rows.length === 0 ? (
				<p className="text-muted-foreground text-sm">No audit entries match these filters.</p>
			) : data ? (
				<>
					<Table>
						<TableHeader>
							<TableRow>
								<TableHead>When</TableHead>
								<TableHead>Actor</TableHead>
								<TableHead>Action</TableHead>
								<TableHead>Target</TableHead>
								<TableHead>Outcome</TableHead>
								<TableHead>Changes</TableHead>
							</TableRow>
						</TableHeader>
						<TableBody>
							{data.rows.map(entry => (
								<TableRow key={entry.id}>
									<TableCell>{formatWhen(entry.createdAt)}</TableCell>
									<TableCell>{entry.actorId ?? entry.actorType}</TableCell>
									<TableCell className="font-mono text-xs">{entry.action}</TableCell>
									<TableCell>
										{entry.resourceType}
										{entry.resourceId ? ` · ${entry.resourceId}` : ""}
									</TableCell>
									<TableCell>{entry.outcome === "denied" ? "Denied" : "Recorded"}</TableCell>
									<TableCell>
										<ChangeDetail entry={entry} />
									</TableCell>
								</TableRow>
							))}
						</TableBody>
					</Table>
					<div className="flex items-center justify-between text-sm">
						<span>
							Page {data.page} of {totalPages} · {data.total} entries
						</span>
						<div className="flex gap-2">
							<Button variant="outline" disabled={data.page <= 1} onClick={() => goToPage(data.page - 1)}>
								Previous
							</Button>
							<Button
								variant="outline"
								disabled={data.page >= totalPages}
								onClick={() => goToPage(data.page + 1)}
							>
								Next
							</Button>
						</div>
					</div>
				</>
			) : null}
		</section>
	)
}
