"use client"

import { useState } from "react"
import Link from "next/link"
import { Clock01Icon, FolderLibraryIcon, LockIcon, RefreshIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { toast } from "sonner"

import type { RetentionClass, RetentionPreview, RetentionSettings } from "@repo/contracts"

import { PageHeader } from "@/core/components/page-header"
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
	CardFooter,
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
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/core/components/ui/input-group"
import {
	Sheet,
	SheetContent,
	SheetDescription,
	SheetHeader,
	SheetTitle,
} from "@/core/components/ui/sheet"
import { Skeleton } from "@/core/components/ui/skeleton"
import { Spinner } from "@/core/components/ui/spinner"
import { ToggleGroup, ToggleGroupItem } from "@/core/components/ui/toggle-group"
import {
	isRetentionPermissionError,
	useRetentionPreview,
	useRetentionSettings,
	useUpdateRetentionSettings,
} from "@/features/retention/api/retention.hooks"
import {
	classChanged,
	countChanges,
	cutoffDate,
	heldCounts,
	parseDays,
	RETENTION_CLASS_INFO,
	RETENTION_CLASS_ORDER,
	RETENTION_QUICK_PICKS,
} from "@/features/retention/lib/retention"

const HEADER = {
	icon: FolderLibraryIcon,
	title: "Data retention",
	description:
		"Choose how long each kind of data is kept. Nothing is removed until you set a period.",
} as const

function NoAccess() {
	return (
		<section className="flex w-full max-w-5xl flex-col gap-6">
			<PageHeader {...HEADER} />
			<Empty className="border">
				<EmptyHeader>
					<EmptyMedia variant="icon">
						<HugeiconsIcon icon={LockIcon} strokeWidth={2} />
					</EmptyMedia>
					<EmptyTitle>No access</EmptyTitle>
					<EmptyDescription>
						You do not have permission to manage data retention (requires
						settings.retention.manage). Ask an administrator for access.
					</EmptyDescription>
				</EmptyHeader>
			</Empty>
		</section>
	)
}

function formatDate(value: Date | string | null): string {
	if (!value) return "—"
	return new Date(value).toLocaleDateString("en-PH", {
		timeZone: "Asia/Manila",
		year: "numeric",
		month: "short",
		day: "numeric",
	})
}

function ClassCard({
	cls,
	saved,
	value,
	onChange,
	onInvalid,
}: Readonly<{
	cls: RetentionClass
	saved: RetentionSettings
	value: RetentionSettings
	onChange: (next: RetentionSettings) => void
	/** Tells the editor whether the days field currently holds something that cannot be saved. */
	onInvalid: (cls: RetentionClass, invalid: boolean) => void
}>) {
	const info = RETENTION_CLASS_INFO[cls]
	const current = value[cls]
	const [text, setText] = useState(current.days === null ? "" : String(current.days))
	const parsed = parseDays(text)
	const changed = classChanged(saved, value, cls)
	const locked = info.actions.length === 1

	function setDays(days: number | null) {
		setText(days === null ? "" : String(days))
		onInvalid(cls, false)
		onChange({ ...value, [cls]: { ...current, days } } as RetentionSettings)
	}

	function setAction(action: "anonymize" | "delete") {
		onChange({ ...value, [cls]: { ...current, action } } as RetentionSettings)
	}

	const deleting = current.action === "delete"

	return (
		<Card>
			<CardHeader>
				<div className="flex items-center justify-between gap-2">
					<CardTitle>{info.label}</CardTitle>
					{changed ? (
						<Badge variant="secondary" className="bg-primary/10 text-primary">
							Changed
						</Badge>
					) : null}
				</div>
				<CardDescription>{info.description}</CardDescription>
			</CardHeader>
			<CardContent className="flex flex-col gap-4">
				<div className="flex flex-wrap items-end gap-x-6 gap-y-4">
					<Field className="w-auto">
						<FieldLabel htmlFor={`days-${cls}`}>Keep for</FieldLabel>
						<div className="flex flex-wrap items-center gap-2">
							<InputGroup className="w-36">
								<InputGroupInput
									id={`days-${cls}`}
									inputMode="numeric"
									placeholder="Off"
									value={text}
									aria-invalid={parsed === undefined ? true : undefined}
									onChange={event => {
										const next = event.target.value
										setText(next)
										const days = parseDays(next)
										onInvalid(cls, days === undefined)
										if (days !== undefined) {
											onChange({ ...value, [cls]: { ...current, days } } as RetentionSettings)
										}
									}}
								/>
								<InputGroupAddon align="inline-end">days</InputGroupAddon>
							</InputGroup>
							<ToggleGroup
								variant="outline"
								size="sm"
								spacing={1}
								aria-label={`Quick periods for ${info.label}`}
								value={current.days === null ? ["off"] : [String(current.days)]}
								onValueChange={next => {
									const pick = next[0]
									if (!pick) return
									setDays(pick === "off" ? null : Number(pick))
								}}
							>
								{RETENTION_QUICK_PICKS.map(days => (
									<ToggleGroupItem key={days} value={String(days)}>
										{days}
									</ToggleGroupItem>
								))}
								<ToggleGroupItem value="off">Off</ToggleGroupItem>
							</ToggleGroup>
						</div>
					</Field>
					<Field className="w-auto">
						<FieldLabel>After that period</FieldLabel>
						<ToggleGroup
							variant="outline"
							aria-label={`Action for ${info.label}`}
							value={[current.action]}
							onValueChange={next => {
								const pick = next[0]
								if (!locked && (pick === "anonymize" || pick === "delete")) setAction(pick)
							}}
						>
							<ToggleGroupItem
								value="anonymize"
								disabled={locked && current.action !== "anonymize"}
							>
								Anonymize
							</ToggleGroupItem>
							{locked ? null : <ToggleGroupItem value="delete">Delete</ToggleGroupItem>}
						</ToggleGroup>
					</Field>
				</div>
				{parsed === undefined ? (
					<p role="alert" className="text-destructive text-xs">
						Enter a whole number of days from 1 to 3650, or leave it empty to turn this off.
					</p>
				) : null}
				{locked ? (
					<p className="text-muted-foreground flex items-center gap-1.5 text-xs">
						<HugeiconsIcon icon={LockIcon} strokeWidth={2} className="size-3.5" />
						Conversations can only be anonymized. Their interaction events must survive for
						analytics.
					</p>
				) : null}
			</CardContent>
			<CardFooter className="border-t text-sm">
				<p className="flex items-center gap-2">
					<HugeiconsIcon
						icon={Clock01Icon}
						strokeWidth={2}
						className="text-muted-foreground size-4 shrink-0"
					/>
					{parsed === undefined ? (
						<span className="text-muted-foreground">
							Fix the number of days above. This card cannot be saved until it is valid.
						</span>
					) : current.days === null ? (
						<span className="text-muted-foreground">Not configured. Nothing is removed.</span>
					) : (
						<span>
							{cls === "conversations" ? "Closed conversations" : info.label} created before{" "}
							<strong>{cutoffDate(current.days)}</strong> are{" "}
							<strong className={deleting ? "text-destructive" : ""}>
								{deleting ? "permanently deleted" : "anonymized"}
							</strong>{" "}
							at the next daily run.
						</span>
					)}
				</p>
			</CardFooter>
		</Card>
	)
}

function PreviewPanel({
	preview,
	isFetching,
	isError,
	errorMessage,
	onRefresh,
}: Readonly<{
	preview: RetentionPreview | undefined
	isFetching: boolean
	isError: boolean
	errorMessage: string | undefined
	onRefresh: () => void
}>) {
	const [heldOpen, setHeldOpen] = useState(false)
	// `held` counts items of each class. Only the conversations row is a count of conversations;
	// scam submissions and contacts of a held conversation are counted next to it, not as more chats.
	const { conversations: heldConversations, related: heldRelated } = heldCounts(
		preview?.classes ?? []
	)

	return (
		<Card>
			<CardHeader>
				<div className="flex items-start justify-between gap-2">
					<div>
						<CardTitle>Next run would remove</CardTitle>
						<CardDescription>
							Dry run, nothing is changed.
							{preview
								? ` Updated ${new Date(preview.generatedAt).toLocaleString("en-PH", { timeZone: "Asia/Manila", dateStyle: "medium", timeStyle: "short" })}.`
								: ""}
						</CardDescription>
					</div>
					<Button
						variant="outline"
						size="icon-sm"
						aria-label="Refresh preview"
						onClick={onRefresh}
						disabled={isFetching}
					>
						{isFetching ? <Spinner /> : <HugeiconsIcon icon={RefreshIcon} strokeWidth={2} />}
					</Button>
				</div>
			</CardHeader>
			<CardContent className="flex flex-col gap-3">
				{isError ? (
					<p role="alert" className="text-destructive text-sm">
						{errorMessage ?? "Could not load the preview."}
					</p>
				) : !preview ? (
					<Skeleton className="h-24 w-full" />
				) : (
					<>
						<ul className="flex flex-col divide-y">
							{preview.classes.map(row => {
								const info = RETENTION_CLASS_INFO[row.class]
								const deleting = row.action === "delete"
								return (
									<li
										key={row.class}
										className="flex items-start justify-between gap-3 py-3 text-sm first:pt-0"
									>
										<div>
											<div className="font-medium">{info.label}</div>
											<div className="text-muted-foreground text-xs">
												{row.periodDays === null
													? "Not configured"
													: row.wouldRemove === 0
														? "Nothing past its period"
														: `${formatDate(row.from)} – ${formatDate(row.to)}`}
											</div>
											{row.images > 0 ? (
												<div className="text-muted-foreground text-xs">
													incl. {row.images} stored{" "}
													{row.images === 1 ? "screenshot" : "screenshots"}
												</div>
											) : null}
										</div>
										<div className="text-right">
											<div className="text-2xl leading-none font-semibold tabular-nums">
												{row.wouldRemove}
											</div>
											<div
												className={`text-xs ${deleting ? "text-destructive" : "text-muted-foreground"}`}
											>
												will be {deleting ? "deleted" : "anonymized"}
											</div>
										</div>
									</li>
								)
							})}
						</ul>
						{heldConversations > 0 || heldRelated > 0 || preview.heldConversationIds.length > 0 ? (
							<div
								role="note"
								className="flex flex-col items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900"
							>
								<p className="flex items-start gap-2">
									<HugeiconsIcon
										icon={LockIcon}
										strokeWidth={2}
										className="mt-0.5 size-4 shrink-0"
									/>
									<span>
										<strong>
											{heldConversations}{" "}
											{heldConversations === 1 ? "conversation is" : "conversations are"}
										</strong>{" "}
										past their period but kept by a legal hold.
										{heldRelated > 0
											? ` ${heldRelated} scam ${heldRelated === 1 ? "submission or contact" : "submissions and contacts"} of held conversations ${heldRelated === 1 ? "is" : "are"} kept with ${heldConversations === 1 ? "it" : "them"}.`
											: ""}
									</span>
								</p>
								{preview.heldConversationIds.length > 0 ? (
									<Button variant="outline" size="sm" onClick={() => setHeldOpen(true)}>
										View held conversations
									</Button>
								) : null}
							</div>
						) : null}
						<p className="text-muted-foreground text-xs">
							The run starts every day at 3:00 AM Manila time. Open conversations are never removed,
							however old they are.
						</p>
					</>
				)}
			</CardContent>

			<Sheet open={heldOpen} onOpenChange={setHeldOpen}>
				<SheetContent className="w-full sm:max-w-md">
					<SheetHeader>
						<SheetTitle>Held conversations</SheetTitle>
						<SheetDescription>
							Past the conversation period but kept by a legal hold. Open one to release the hold.
						</SheetDescription>
					</SheetHeader>
					<ul className="flex flex-col gap-2 overflow-y-auto px-4 pb-4">
						{(preview?.heldConversationIds ?? []).map(id => (
							<li key={id}>
								<Button
									variant="outline"
									className="w-full justify-between font-mono text-xs"
									render={<Link href={`/transcripts?reference=${id}`} />}
									nativeButton={false}
								>
									{id}
									<HugeiconsIcon icon={LockIcon} strokeWidth={2} />
								</Button>
							</li>
						))}
						{preview?.heldConversationIdsTruncated ? (
							<li className="text-muted-foreground text-xs">
								More conversations are held than are listed here.
							</li>
						) : null}
					</ul>
				</SheetContent>
			</Sheet>
		</Card>
	)
}

function RetentionEditor({ saved }: Readonly<{ saved: RetentionSettings }>) {
	const update = useUpdateRetentionSettings()
	const preview = useRetentionPreview()
	const [draft, setDraft] = useState<RetentionSettings>(saved)
	const [confirmOpen, setConfirmOpen] = useState(false)
	const [resetCount, setResetCount] = useState(0)
	const [invalid, setInvalid] = useState<ReadonlySet<RetentionClass>>(new Set())

	function markInvalid(cls: RetentionClass, bad: boolean) {
		setInvalid(current => {
			if (current.has(cls) === bad) return current
			const next = new Set(current)
			if (bad) next.add(cls)
			else next.delete(cls)
			return next
		})
	}

	const changes = countChanges(saved, draft)
	const removing = RETENTION_CLASS_ORDER.filter(
		key => draft[key].days !== null && classChanged(saved, draft, key)
	)

	function save() {
		setConfirmOpen(false)
		update.mutate(draft, {
			onSuccess: data => {
				setDraft(data)
				toast.success("Retention settings saved", {
					description: "The next daily run uses the new periods.",
				})
			},
			onError: error =>
				toast.error(error instanceof Error ? error.message : "Could not save retention settings"),
		})
	}

	return (
		<>
			<div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
				<div className="flex flex-col gap-4">
					{RETENTION_CLASS_ORDER.map(cls => (
						<ClassCard
							key={`${cls}-${resetCount}`}
							cls={cls}
							saved={saved}
							value={draft}
							onChange={setDraft}
							onInvalid={markInvalid}
						/>
					))}
				</div>
				<div className="lg:sticky lg:top-4 lg:self-start">
					<PreviewPanel
						preview={preview.data}
						isFetching={preview.isFetching}
						isError={preview.isError}
						errorMessage={preview.error?.message}
						onRefresh={() => void preview.refetch()}
					/>
				</div>
			</div>

			<div className="bg-background sticky bottom-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border px-4 py-3 shadow-sm">
				<span className="flex items-center gap-2 text-sm">
					{changes > 0 || invalid.size > 0 ? (
						<span aria-hidden="true" className="bg-primary size-2 rounded-full" />
					) : null}
					{invalid.size > 0
						? "Fix the field marked in red to save"
						: changes === 0
							? "No unsaved changes"
							: `${changes} unsaved ${changes === 1 ? "change" : "changes"}`}
				</span>
				<div className="flex gap-2">
					<Button
						variant="outline"
						disabled={(changes === 0 && invalid.size === 0) || update.isPending}
						onClick={() => {
							setDraft(saved)
							setInvalid(new Set())
							setResetCount(count => count + 1)
						}}
					>
						Discard
					</Button>
					<Button
						disabled={changes === 0 || invalid.size > 0 || update.isPending}
						onClick={() => setConfirmOpen(true)}
					>
						{update.isPending ? "Saving..." : "Save changes"}
					</Button>
				</div>
			</div>

			<AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>Save these retention changes?</AlertDialogTitle>
						<AlertDialogDescription>
							{removing.length > 0
								? "Data older than the new periods is removed at the next daily run at 03:00 Manila time. Removed data cannot be recovered."
								: "The next daily run at 03:00 Manila time uses the new settings."}
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel>Keep editing</AlertDialogCancel>
						<AlertDialogAction onClick={save}>Save changes</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</>
	)
}

export function RetentionView({ canManage }: Readonly<{ canManage: boolean }>) {
	const settings = useRetentionSettings(canManage)

	if (!canManage || (settings.isError && isRetentionPermissionError(settings.error))) {
		return <NoAccess />
	}

	return (
		<section className="flex w-full max-w-5xl flex-col gap-6">
			<PageHeader {...HEADER} />
			{settings.isPending ? (
				<div className="flex flex-col gap-3">
					<Skeleton className="h-40 w-full" />
					<Skeleton className="h-40 w-full" />
				</div>
			) : settings.isError ? (
				<p role="alert" className="text-destructive text-sm">
					{settings.error.message}
				</p>
			) : (
				<RetentionEditor key={JSON.stringify(settings.data)} saved={settings.data} />
			)}
		</section>
	)
}
