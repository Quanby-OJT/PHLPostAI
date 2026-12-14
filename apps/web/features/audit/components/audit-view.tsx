"use client"

import { Fragment, useState, type FormEvent } from "react"
import {
	Calendar03Icon,
	CheckmarkBadge01Icon,
	Download04Icon,
	FilterHorizontalIcon,
	Search01Icon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import type { DateRange } from "react-day-picker"

import type { AuditEntry, AuditSearch } from "@repo/contracts"

import { PageHeader } from "@/core/components/page-header"
import { Alert, AlertDescription } from "@/core/components/ui/alert"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import { Calendar } from "@/core/components/ui/calendar"
import {
	CodeBlock,
	CodeBlockActions,
	CodeBlockContent,
	CodeBlockCopyButton,
	CodeBlockHeader,
	CodeBlockLine,
	CodeBlockTitle,
} from "@/core/components/ui/code-block"
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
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
import {
	Empty,
	EmptyDescription,
	EmptyHeader,
	EmptyMedia,
	EmptyTitle,
} from "@/core/components/ui/empty"
import { Field, FieldLabel } from "@/core/components/ui/field"
import { Input } from "@/core/components/ui/input"
import { Popover, PopoverContent, PopoverTrigger } from "@/core/components/ui/popover"
import { Skeleton } from "@/core/components/ui/skeleton"
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/core/components/ui/table"
import { ToggleGroup, ToggleGroupItem } from "@/core/components/ui/toggle-group"
import { useIsMobile } from "@/core/hooks/use-mobile"
import {
	exportAudit,
	isAuditPermissionError,
	useAuditSearch,
} from "@/features/audit/api/audit.hooks"
import {
	activeAuditChips,
	AUDIT_PAGE_SIZE,
	diffLines,
	EMPTY_AUDIT_FILTERS,
	formatDayTime,
	fromIsoDate,
	manilaDate,
	removeAuditChip,
	shortId,
	toAuditSearch,
	toIsoDate,
	validateAuditRange,
	type AuditFilterForm,
} from "@/features/audit/lib/audit-filters"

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
					<EmptyDescription>
						Ask an administrator for the audit.log.view permission.
					</EmptyDescription>
				</EmptyHeader>
			</Empty>
		</section>
	)
}

function formatWhen(value: Date | string): string {
	return new Date(value).toLocaleString("en-PH", { timeZone: "Asia/Manila" })
}

/** The action prefix (before the last dot) is dimmed so the verb stands out. */
function ActionText({ action }: Readonly<{ action: string }>) {
	const dot = action.lastIndexOf(".")
	if (dot === -1) return <span className="font-mono text-xs font-medium">{action}</span>
	return (
		<span className="font-mono text-xs">
			<span className="text-muted-foreground">{action.slice(0, dot + 1)}</span>
			<span className="font-medium">{action.slice(dot + 1)}</span>
		</span>
	)
}

function ActorText({ entry }: Readonly<{ entry: AuditEntry }>) {
	if (entry.actorId)
		return (
			<span className="font-mono text-xs" title={entry.actorId}>
				{shortId(entry.actorId)}
			</span>
		)
	return (
		<Badge variant="outline">{entry.actorType === "system" ? "System" : entry.actorType}</Badge>
	)
}

function OutcomeBadge({ entry }: Readonly<{ entry: AuditEntry }>) {
	return entry.outcome === "denied" ? (
		<Badge variant="destructive">Denied</Badge>
	) : (
		<Badge variant="secondary">Recorded</Badge>
	)
}

function DiffPane({
	title,
	lines,
	variant,
}: Readonly<{
	title: string
	lines: { text: string; changed: boolean }[]
	variant: "added" | "removed"
}>) {
	return (
		<CodeBlock size="sm">
			<CodeBlockHeader>
				<CodeBlockTitle>{title}</CodeBlockTitle>
				<CodeBlockActions>
					<CodeBlockCopyButton value={lines.map(line => line.text).join("\n")} />
				</CodeBlockActions>
			</CodeBlockHeader>
			<CodeBlockContent aria-label={`${title} values`}>
				{lines.map((line, index) => (
					<CodeBlockLine
						key={index}
						variant={line.changed ? variant : "default"}
						className={
							line.changed && variant === "added"
								? "bg-emerald-500/10 after:text-emerald-600 dark:after:text-emerald-400"
								: undefined
						}
					>
						{line.text}
					</CodeBlockLine>
				))}
			</CodeBlockContent>
		</CodeBlock>
	)
}

function ChangeDetail({
	entry,
	open,
	onToggle,
}: Readonly<{ entry: AuditEntry; open: boolean; onToggle: () => void }>) {
	if (entry.before === null && entry.after === null) {
		return <span className="text-muted-foreground">—</span>
	}
	return (
		<Button variant="link" size="sm" aria-expanded={open} onClick={onToggle} className="h-auto p-0">
			{open ? "Hide changes" : "View changes"}
		</Button>
	)
}

function ChangePanel({ entry }: Readonly<{ entry: AuditEntry }>) {
	const diff = diffLines(entry.before, entry.after)
	return (
		<div className="grid gap-3 md:grid-cols-2">
			<DiffPane title="Before" lines={diff.before} variant="removed" />
			<DiffPane title="After" lines={diff.after} variant="added" />
		</div>
	)
}

export function AuditView({ hasAccess, canExport }: { hasAccess: boolean; canExport: boolean }) {
	const [form, setForm] = useState<AuditFilterForm>(EMPTY_AUDIT_FILTERS)
	const [applied, setApplied] = useState<AuditSearch | null>(null)
	const [formError, setFormError] = useState<string | null>(null)
	const [exportError, setExportError] = useState<string | null>(null)
	const [exporting, setExporting] = useState(false)
	const [exportOpen, setExportOpen] = useState(false)
	const [exportFormat, setExportFormat] = useState<"csv" | "json">("csv")
	const [filtersOpen, setFiltersOpen] = useState(false)
	const [openEntry, setOpenEntry] = useState<string | null>(null)
	const isMobile = useIsMobile()

	const query = useAuditSearch(hasAccess ? applied : null)

	if (!hasAccess) return <NoAccess />

	function update<K extends keyof AuditFilterForm>(key: K, value: AuditFilterForm[K]) {
		setForm(current => ({ ...current, [key]: value }))
	}

	function search(next: AuditFilterForm) {
		const error = validateAuditRange(next)
		setFormError(error)
		if (error) return false
		setExportError(null)
		setApplied(toAuditSearch(next, 1))
		return true
	}

	function onSubmit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault()
		if (search(form)) setFiltersOpen(false)
	}

	/** Changes the form and searches again straight away (chips and quick filters). */
	function apply(next: AuditFilterForm) {
		setForm(next)
		search(next)
	}

	function goToPage(page: number) {
		if (!applied) return
		setApplied({ ...applied, page })
	}

	async function onExport() {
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
				format: exportFormat,
			})
			setExportOpen(false)
		} catch (error) {
			setExportError(error instanceof Error ? error.message : "Export failed.")
		} finally {
			setExporting(false)
		}
	}

	const permissionDenied = query.error && isAuditPermissionError(query.error)
	const data = query.data
	const totalPages = data ? Math.max(1, Math.ceil(data.total / AUDIT_PAGE_SIZE)) : 1
	const chips = activeAuditChips(form)
	const range: DateRange | undefined =
		form.from || form.to ? { from: fromIsoDate(form.from), to: fromIsoDate(form.to) } : undefined

	const filterFields = (
		<div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
			<Field>
				<FieldLabel htmlFor="audit-actor">Actor (user id)</FieldLabel>
				<Input
					id="audit-actor"
					value={form.actor}
					onChange={e => update("actor", e.target.value)}
				/>
			</Field>
			<Field>
				<FieldLabel htmlFor="audit-action">Action (prefix)</FieldLabel>
				<Input
					id="audit-action"
					value={form.action}
					placeholder="e.g. users. or rbac.denied"
					onChange={e => update("action", e.target.value)}
				/>
			</Field>
			<Field>
				<FieldLabel htmlFor="audit-target">Target (type or id)</FieldLabel>
				<Input
					id="audit-target"
					value={form.target}
					onChange={e => update("target", e.target.value)}
				/>
			</Field>
			<Field>
				<FieldLabel>Outcome</FieldLabel>
				<ToggleGroup
					variant="outline"
					aria-label="Outcome"
					value={[form.outcome || "all"]}
					onValueChange={value => {
						const pick = value[0]
						if (pick) update("outcome", pick === "all" ? "" : (pick as AuditFilterForm["outcome"]))
					}}
				>
					<ToggleGroupItem value="all">All</ToggleGroupItem>
					<ToggleGroupItem value="recorded">Recorded</ToggleGroupItem>
					<ToggleGroupItem value="denied">Denied</ToggleGroupItem>
				</ToggleGroup>
			</Field>
			<Field className="sm:col-span-1 lg:col-span-2">
				<FieldLabel>Date range (Manila)</FieldLabel>
				<Popover>
					<PopoverTrigger
						render={<Button variant="outline" className="w-full justify-start font-normal" />}
					>
						<HugeiconsIcon icon={Calendar03Icon} strokeWidth={2} data-icon="inline-start" />
						{form.from || form.to ? `${form.from || "…"} to ${form.to || "…"}` : "Any date"}
					</PopoverTrigger>
					<PopoverContent className="w-auto p-0" align="start">
						<Calendar
							mode="range"
							numberOfMonths={isMobile ? 1 : 2}
							selected={range}
							onSelect={next =>
								setForm(current => ({
									...current,
									from: next?.from ? toIsoDate(next.from) : "",
									to: next?.to ? toIsoDate(next.to) : "",
								}))
							}
						/>
					</PopoverContent>
				</Popover>
			</Field>
		</div>
	)

	return (
		<section className="flex w-full max-w-6xl flex-col gap-6">
			<PageHeader
				icon={CheckmarkBadge01Icon}
				title="Audit log"
				description="Search who did what and when. Newest first. Every export is itself recorded."
			/>

			{isMobile ? (
				<>
					<Button variant="outline" onClick={() => setFiltersOpen(true)}>
						<HugeiconsIcon icon={FilterHorizontalIcon} strokeWidth={2} data-icon="inline-start" />
						Filters{chips.length > 0 ? ` (${chips.length})` : ""}
					</Button>
					<Drawer open={filtersOpen} onOpenChange={setFiltersOpen}>
						<DrawerContent>
							<DrawerHeader className="group-data-[vaul-drawer-direction=bottom]/drawer-content:text-left">
								<DrawerTitle>Filters</DrawerTitle>
								<DrawerDescription>Only the filters you set are applied.</DrawerDescription>
							</DrawerHeader>
							<form
								id="audit-filters-mobile"
								onSubmit={onSubmit}
								aria-label="Audit filters"
								className="max-h-[60vh] overflow-y-auto px-4"
							>
								{filterFields}
								{formError ? (
									<p role="alert" className="text-destructive mt-2 text-sm">
										{formError}
									</p>
								) : null}
							</form>
							<DrawerFooter>
								<Button type="submit" form="audit-filters-mobile">
									Search
								</Button>
							</DrawerFooter>
						</DrawerContent>
					</Drawer>
				</>
			) : (
				<form
					onSubmit={onSubmit}
					className="flex flex-col gap-3 rounded-lg border p-4"
					aria-label="Audit filters"
				>
					{filterFields}
					<div className="flex flex-wrap items-center gap-2">
						<Button type="submit">
							<HugeiconsIcon icon={Search01Icon} strokeWidth={2} data-icon="inline-start" />
							Search
						</Button>
						<span className="text-muted-foreground text-xs">Quick filters:</span>
						<Button
							type="button"
							variant="outline"
							size="sm"
							onClick={() => apply({ ...form, outcome: "denied" })}
						>
							Denied only
						</Button>
						<Button
							type="button"
							variant="outline"
							size="sm"
							onClick={() => apply({ ...form, from: manilaDate(7), to: manilaDate(0) })}
						>
							Last 7 days
						</Button>
						<Button
							type="button"
							variant="outline"
							size="sm"
							onClick={() => apply({ ...form, action: "users." })}
						>
							Account changes
						</Button>
						{formError ? (
							<p role="alert" className="text-destructive text-sm">
								{formError}
							</p>
						) : null}
					</div>
				</form>
			)}

			{applied && chips.length > 0 ? (
				<div className="flex flex-wrap items-center gap-2">
					{chips.map(chip => (
						<Badge key={chip.key} variant="secondary" className="gap-1 pr-1">
							{chip.label}
							<button
								type="button"
								aria-label={`Remove filter ${chip.label}`}
								className="hover:text-destructive px-1"
								onClick={() => apply(removeAuditChip(form, chip.key))}
							>
								×
							</button>
						</Badge>
					))}
					<Button variant="ghost" size="xs" onClick={() => apply(EMPTY_AUDIT_FILTERS)}>
						Clear all
					</Button>
				</div>
			) : null}

			{applied && canExport && data ? (
				<div className="flex flex-wrap items-center justify-between gap-2">
					<span className="text-muted-foreground text-sm">
						{data.total === 0
							? "No entries"
							: `Showing ${(data.page - 1) * AUDIT_PAGE_SIZE + 1}–${Math.min(data.page * AUDIT_PAGE_SIZE, data.total)} of ${data.total}`}
					</span>
					<Button
						variant="outline"
						onClick={() => {
							setExportError(null)
							setExportOpen(true)
						}}
					>
						<HugeiconsIcon icon={Download04Icon} strokeWidth={2} data-icon="inline-start" />
						Export
					</Button>
				</div>
			) : null}

			{!applied ? (
				<Empty className="border">
					<EmptyHeader>
						<EmptyMedia variant="icon">
							<HugeiconsIcon icon={Search01Icon} strokeWidth={2} />
						</EmptyMedia>
						<EmptyTitle>Search the audit log</EmptyTitle>
						<EmptyDescription>
							Apply a filter, or choose Search with none to see the newest entries.
						</EmptyDescription>
					</EmptyHeader>
				</Empty>
			) : query.isPending ? (
				<Skeleton className="h-40 w-full" />
			) : permissionDenied ? (
				<p role="alert">You don&apos;t have permission to view the audit log.</p>
			) : query.error ? (
				<p role="alert" className="text-destructive">
					{query.error instanceof Error ? query.error.message : "Search failed."}
				</p>
			) : data && data.rows.length === 0 ? (
				<Empty className="border">
					<EmptyHeader>
						<EmptyMedia variant="icon">
							<HugeiconsIcon icon={CheckmarkBadge01Icon} strokeWidth={2} />
						</EmptyMedia>
						<EmptyTitle>No audit entries match</EmptyTitle>
						<EmptyDescription>Try a wider date range or remove a filter.</EmptyDescription>
					</EmptyHeader>
					<Button variant="outline" onClick={() => apply(EMPTY_AUDIT_FILTERS)}>
						Clear filters
					</Button>
				</Empty>
			) : data ? (
				<>
					{isMobile ? (
						<ul className="flex flex-col gap-2">
							{data.rows.map(entry => (
								<li key={entry.id} className="flex flex-col gap-2 rounded-lg border p-3">
									<div className="flex items-center justify-between gap-2">
										<ActionText action={entry.action} />
										<OutcomeBadge entry={entry} />
									</div>
									<div className="text-muted-foreground text-xs">
										{formatWhen(entry.createdAt)} · <ActorText entry={entry} />
									</div>
									<div className="text-xs">
										<Badge variant="outline">{entry.resourceType}</Badge>
										{entry.resourceId ? (
											<span className="ml-1 font-mono">{entry.resourceId}</span>
										) : null}
									</div>
									<ChangeDetail
										entry={entry}
										open={openEntry === entry.id}
										onToggle={() => setOpenEntry(openEntry === entry.id ? null : entry.id)}
									/>
									{openEntry === entry.id ? <ChangePanel entry={entry} /> : null}
								</li>
							))}
						</ul>
					) : (
						<div className="rounded-lg border">
							<Table>
								<TableHeader>
									<TableRow>
										<TableHead>When (Manila)</TableHead>
										<TableHead>Actor</TableHead>
										<TableHead>Action</TableHead>
										<TableHead>Target</TableHead>
										<TableHead>Outcome</TableHead>
										<TableHead>Changes</TableHead>
									</TableRow>
								</TableHeader>
								<TableBody>
									{data.rows.map(entry => {
										const when = formatDayTime(entry.createdAt)
										const open = openEntry === entry.id
										return (
											<Fragment key={entry.id}>
												<TableRow data-state={open ? "selected" : undefined}>
													<TableCell className="align-top whitespace-nowrap">
														<div className="font-medium">{when.day}</div>
														<div className="text-muted-foreground text-xs">{when.time}</div>
													</TableCell>
													<TableCell className="align-top">
														<ActorText entry={entry} />
													</TableCell>
													<TableCell className="align-top">
														<ActionText action={entry.action} />
													</TableCell>
													<TableCell className="align-top">
														<div className="flex flex-wrap items-center gap-1.5">
															<Badge variant="outline">{entry.resourceType}</Badge>
															{entry.resourceId ? (
																<span
																	className="text-muted-foreground font-mono text-xs"
																	title={entry.resourceId}
																>
																	{shortId(entry.resourceId)}
																</span>
															) : null}
														</div>
													</TableCell>
													<TableCell className="align-top">
														<OutcomeBadge entry={entry} />
													</TableCell>
													<TableCell className="align-top">
														<ChangeDetail
															entry={entry}
															open={open}
															onToggle={() => setOpenEntry(open ? null : entry.id)}
														/>
													</TableCell>
												</TableRow>
												{open ? (
													<TableRow className="bg-muted/30 hover:bg-muted/30">
														<TableCell colSpan={6}>
															<ChangePanel entry={entry} />
														</TableCell>
													</TableRow>
												) : null}
											</Fragment>
										)
									})}
								</TableBody>
							</Table>
						</div>
					)}
					<div className="flex items-center justify-between text-sm">
						<span>
							Page {data.page} of {totalPages} · {data.total} entries
						</span>
						<div className="flex gap-2">
							<Button
								variant="outline"
								disabled={data.page <= 1}
								onClick={() => goToPage(data.page - 1)}
							>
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

			<Dialog open={exportOpen} onOpenChange={setExportOpen}>
				<DialogContent>
					<DialogHeader>
						<DialogTitle>Export these entries?</DialogTitle>
						<DialogDescription>
							Exports everything that matches the current filters, up to 10,000 entries. The export
							itself is recorded in the audit log.
						</DialogDescription>
					</DialogHeader>
					<Field>
						<FieldLabel>Format</FieldLabel>
						<ToggleGroup
							variant="outline"
							aria-label="Export format"
							value={[exportFormat]}
							onValueChange={value => {
								const pick = value[0]
								if (pick === "csv" || pick === "json") setExportFormat(pick)
							}}
						>
							<ToggleGroupItem value="csv">CSV</ToggleGroupItem>
							<ToggleGroupItem value="json">JSON</ToggleGroupItem>
						</ToggleGroup>
					</Field>
					{exportError ? (
						<Alert variant="destructive">
							<AlertDescription>{exportError}</AlertDescription>
						</Alert>
					) : null}
					<DialogFooter>
						<Button variant="outline" onClick={() => setExportOpen(false)}>
							Cancel
						</Button>
						<Button disabled={exporting} onClick={() => void onExport()}>
							{exporting ? "Exporting..." : `Export ${exportFormat.toUpperCase()}`}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</section>
	)
}
