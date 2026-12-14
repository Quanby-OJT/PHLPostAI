"use client"

import { useState } from "react"
import {
	Copy01Icon,
	Download04Icon,
	FolderLibraryIcon,
	InformationCircleIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { toast } from "sonner"

import {
	EXPORT_DATASET_LABELS,
	EXPORT_DATASETS,
	type ExportBundle,
	type ExportDataset,
} from "@repo/contracts"

import { PageHeader } from "@/core/components/page-header"
import {
	Timeline,
	TimelineDate,
	TimelineHeader,
	TimelineIndicator,
	TimelineItem,
	TimelineSeparator,
	TimelineTitle,
} from "@/core/components/reui/timeline"
import { Alert, AlertDescription } from "@/core/components/ui/alert"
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
import { Checkbox } from "@/core/components/ui/checkbox"
import {
	CodeBlock,
	CodeBlockActions,
	CodeBlockContent,
	CodeBlockCopyButton,
	CodeBlockLine,
} from "@/core/components/ui/code-block"
import {
	Empty,
	EmptyDescription,
	EmptyHeader,
	EmptyMedia,
	EmptyTitle,
} from "@/core/components/ui/empty"
import { Field, FieldLabel } from "@/core/components/ui/field"
import {
	Sheet,
	SheetContent,
	SheetDescription,
	SheetHeader,
	SheetTitle,
} from "@/core/components/ui/sheet"
import { Skeleton } from "@/core/components/ui/skeleton"
import { Spinner } from "@/core/components/ui/spinner"
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/core/components/ui/table"
import {
	useDownloadExportBundle,
	useExportBundles,
	useRequestExportBundle,
} from "@/features/exports/api/exports.hooks"
import {
	canDownload,
	DATASET_DESCRIPTIONS,
	DATASET_FORMATS,
	datasetNames,
	expiresIn,
	exportStatusLabel,
	formatBytes,
	formatDayTime,
	isInFlight,
} from "@/features/exports/lib/export-status"

/** How far along the export is: requested, finished, then expired. Drives the history timeline. */
function historyStep(bundle: ExportBundle, now: Date): number {
	if (bundle.expiresAt && new Date(bundle.expiresAt) <= now) return 3
	return bundle.completedAt ? 2 : 1
}

function formatWhen(value: Date | string | null): string {
	if (value === null) return "—"
	return new Date(value).toLocaleString("en-PH", { timeZone: "Asia/Manila" })
}

function NoAccess() {
	return (
		<section className="flex w-full max-w-6xl flex-col gap-6">
			<PageHeader
				icon={FolderLibraryIcon}
				title="Data exports"
				description="Export PHLPost's data in open formats."
			/>
			<Empty className="border">
				<EmptyHeader>
					<EmptyMedia variant="icon">
						<HugeiconsIcon icon={FolderLibraryIcon} strokeWidth={2} />
					</EmptyMedia>
					<EmptyTitle>You don&apos;t have access to data exports</EmptyTitle>
					<EmptyDescription>
						Ask an administrator for the privacy.exports.create permission.
					</EmptyDescription>
				</EmptyHeader>
			</Empty>
		</section>
	)
}

function StatusBadge({ bundle }: Readonly<{ bundle: ExportBundle }>) {
	if (bundle.status === "building" || bundle.status === "queued") {
		return (
			<Badge variant="secondary" className="gap-1">
				<Spinner className="size-3" />
				{exportStatusLabel(bundle.status)}
			</Badge>
		)
	}
	const dot =
		bundle.status === "failed"
			? "bg-red-600"
			: bundle.status === "ready"
				? "bg-green-600"
				: "bg-zinc-500"
	return (
		<Badge variant="outline" className="gap-1.5">
			<span aria-hidden="true" className={`size-1.5 rounded-full ${dot}`} />
			{exportStatusLabel(bundle.status)}
		</Badge>
	)
}

async function copyText(text: string, label: string) {
	try {
		await navigator.clipboard.writeText(text)
		toast.success(`${label} copied`)
	} catch {
		toast.error("Could not copy. Select the text and copy it instead.")
	}
}

function BundleActions({
	bundle,
	onDetails,
	onError,
}: Readonly<{ bundle: ExportBundle; onDetails: () => void; onError: (message: string) => void }>) {
	const download = useDownloadExportBundle()
	const downloading = download.isPending && download.variables?.id === bundle.id

	function handleDownload() {
		download.mutate(bundle, {
			onError: error =>
				onError(error instanceof Error ? error.message : "The export could not be downloaded."),
		})
	}

	return (
		<div className="flex items-center justify-end gap-2">
			{canDownload(bundle, new Date()) ? (
				<Button size="sm" onClick={handleDownload} disabled={downloading}>
					<HugeiconsIcon icon={Download04Icon} strokeWidth={2} data-icon="inline-start" />
					{downloading ? "Downloading…" : "Download"}
				</Button>
			) : isInFlight(bundle) ? (
				<span className="text-muted-foreground text-sm">Preparing…</span>
			) : null}
			<Button size="sm" variant="outline" onClick={onDetails}>
				Details
			</Button>
		</div>
	)
}

function DetailsSheet({
	bundle,
	onClose,
	onRestart,
	onError,
}: Readonly<{
	bundle: ExportBundle | null
	onClose: () => void
	onRestart: (datasets: ExportDataset[]) => void
	onError: (message: string) => void
}>) {
	const download = useDownloadExportBundle()
	return (
		<Sheet open={bundle !== null} onOpenChange={open => !open && onClose()}>
			<SheetContent className="w-full sm:max-w-md">
				{bundle ? (
					<>
						<SheetHeader>
							<SheetTitle>Export details</SheetTitle>
							<SheetDescription>Requested {formatWhen(bundle.createdAt)} (Manila)</SheetDescription>
						</SheetHeader>
						<div className="flex flex-col gap-4 overflow-y-auto px-4 pb-4 text-sm">
							<div className="flex items-center gap-2">
								<StatusBadge bundle={bundle} />
								<span className="text-muted-foreground">{formatBytes(bundle.byteSize)}</span>
							</div>
							<div>
								<div className="text-muted-foreground text-xs">File name</div>
								<div className="font-mono text-xs break-all">phlpost-export-{bundle.id}.tar.gz</div>
							</div>
							{bundle.checksum ? (
								<div className="flex flex-col gap-1">
									<div className="text-muted-foreground text-xs">SHA-256</div>
									<div className="flex items-start gap-2">
										<code className="bg-muted flex-1 rounded-md p-2 font-mono text-xs break-all">
											{bundle.checksum}
										</code>
										<Button
											variant="outline"
											size="icon-sm"
											aria-label="Copy checksum"
											onClick={() => void copyText(bundle.checksum as string, "Checksum")}
										>
											<HugeiconsIcon icon={Copy01Icon} strokeWidth={2} />
										</Button>
									</div>
									<p className="text-muted-foreground text-xs">
										Check the file after downloading with:
									</p>
									<CodeBlock size="sm">
										<CodeBlockContent aria-label="Checksum command" wrap>
											<CodeBlockLine>{`sha256sum phlpost-export-${bundle.id}.tar.gz`}</CodeBlockLine>
										</CodeBlockContent>
										<CodeBlockActions>
											<CodeBlockCopyButton value={`sha256sum phlpost-export-${bundle.id}.tar.gz`} />
										</CodeBlockActions>
									</CodeBlock>
								</div>
							) : null}
							<div>
								<div className="mb-2 text-sm font-semibold">Included data sets</div>
								<ul className="flex flex-wrap gap-1.5">
									{bundle.datasets.map(dataset => (
										<li key={dataset}>
											<Badge variant="secondary">{EXPORT_DATASET_LABELS[dataset]}</Badge>
										</li>
									))}
								</ul>
							</div>
							<div>
								<div className="mb-3 text-sm font-semibold">History</div>
								<Timeline value={historyStep(bundle, new Date())}>
									<TimelineItem step={1}>
										<TimelineHeader>
											<TimelineDate>{formatWhen(bundle.createdAt)}</TimelineDate>
											<TimelineTitle>Requested</TimelineTitle>
										</TimelineHeader>
										<TimelineIndicator />
										<TimelineSeparator />
									</TimelineItem>
									{bundle.completedAt ? (
										<TimelineItem step={2}>
											<TimelineHeader>
												<TimelineDate>{formatWhen(bundle.completedAt)}</TimelineDate>
												<TimelineTitle>
													{bundle.status === "failed" ? "Failed" : "Finished"}
												</TimelineTitle>
											</TimelineHeader>
											<TimelineIndicator />
											<TimelineSeparator />
										</TimelineItem>
									) : null}
									{bundle.expiresAt ? (
										<TimelineItem step={3}>
											<TimelineHeader>
												<TimelineDate>{formatWhen(bundle.expiresAt)}</TimelineDate>
												<TimelineTitle>Available until</TimelineTitle>
											</TimelineHeader>
											<TimelineIndicator />
											<TimelineSeparator />
										</TimelineItem>
									) : null}
								</Timeline>
							</div>
							{bundle.status === "failed" ? (
								<Alert variant="destructive">
									<AlertDescription>
										The bundle could not be built{bundle.error ? ` (${bundle.error})` : ""}. Nothing
										was exported.
									</AlertDescription>
								</Alert>
							) : null}
						</div>
						<div className="mt-auto flex flex-col gap-2 p-4">
							{canDownload(bundle, new Date()) ? (
								<Button
									disabled={download.isPending}
									onClick={() =>
										download.mutate(bundle, {
											onError: error =>
												onError(
													error instanceof Error
														? error.message
														: "The export could not be downloaded."
												),
										})
									}
								>
									<HugeiconsIcon icon={Download04Icon} strokeWidth={2} data-icon="inline-start" />
									Download
								</Button>
							) : null}
							{bundle.status === "failed" ? (
								<Button onClick={() => onRestart([...bundle.datasets])}>
									Start a new export with these data sets
								</Button>
							) : null}
						</div>
					</>
				) : null}
			</SheetContent>
		</Sheet>
	)
}

export function ExportsView({ canExport }: { canExport: boolean }) {
	const [selected, setSelected] = useState<ExportDataset[]>([...EXPORT_DATASETS])
	const [error, setError] = useState<string | null>(null)
	const [detailsId, setDetailsId] = useState<string | null>(null)
	const list = useExportBundles(canExport)
	const request = useRequestExportBundle()

	if (!canExport) return <NoAccess />

	function toggle(dataset: ExportDataset, checked: boolean) {
		setSelected(current =>
			checked ? [...current, dataset] : current.filter(item => item !== dataset)
		)
	}

	async function startExport(datasets: readonly ExportDataset[]) {
		setError(null)
		try {
			await request.mutateAsync({
				datasets: EXPORT_DATASETS.filter(item => datasets.includes(item)),
			})
			setDetailsId(null)
			toast.success("Export started", {
				description: "It builds in the background and appears below.",
			})
		} catch (requestError) {
			setError(
				requestError instanceof Error ? requestError.message : "The export could not be started."
			)
		}
	}

	const bundles = list.data?.bundles ?? []
	const details = bundles.find(bundle => bundle.id === detailsId) ?? null
	const now = new Date()

	return (
		<section className="flex w-full max-w-6xl flex-col gap-6">
			<PageHeader
				icon={FolderLibraryIcon}
				title="Data exports"
				description="Build a downloadable bundle of PHLPost's data, knowledge, settings and logs in open formats. Each request is audited."
			/>

			<Card>
				<CardHeader>
					<div className="flex flex-wrap items-start justify-between gap-2">
						<div>
							<CardTitle>What to include</CardTitle>
							<CardDescription>Choose the data sets for this bundle.</CardDescription>
						</div>
						<div className="flex items-center gap-2 text-sm">
							<span className="text-muted-foreground">
								{selected.length} of {EXPORT_DATASETS.length} selected
							</span>
							<Button variant="ghost" size="xs" onClick={() => setSelected([...EXPORT_DATASETS])}>
								Select all
							</Button>
							<Button variant="ghost" size="xs" onClick={() => setSelected([])}>
								Clear
							</Button>
						</div>
					</div>
				</CardHeader>
				<CardContent className="grid gap-2 sm:grid-cols-2">
					{EXPORT_DATASETS.map(dataset => {
						const checked = selected.includes(dataset)
						return (
							<Field
								key={dataset}
								orientation="horizontal"
								className={`items-start gap-3 rounded-lg border p-3 ${checked ? "border-primary/40 bg-primary/5" : ""}`}
							>
								<Checkbox
									id={`dataset-${dataset}`}
									checked={checked}
									onCheckedChange={value => toggle(dataset, value === true)}
									aria-label={EXPORT_DATASET_LABELS[dataset]}
								/>
								<div className="flex flex-col gap-0.5">
									<FieldLabel htmlFor={`dataset-${dataset}`}>
										{EXPORT_DATASET_LABELS[dataset]}
									</FieldLabel>
									<span className="text-muted-foreground text-xs">
										{DATASET_DESCRIPTIONS[dataset]}
									</span>
									<Badge variant="secondary" className="mt-1 w-fit font-mono text-[11px]">
										{DATASET_FORMATS[dataset]}
									</Badge>
								</div>
							</Field>
						)
					})}
				</CardContent>
				<CardFooter className="flex flex-col items-start gap-3">
					<p className="text-muted-foreground bg-muted/40 flex items-start gap-2 rounded-lg border p-3 text-sm">
						<HugeiconsIcon
							icon={InformationCircleIcon}
							strokeWidth={2}
							className="mt-0.5 size-4 shrink-0"
						/>
						Conversation text is exported as stored, already masked. The bundle is built in the
						background and includes JSON Schema files and a checksum manifest. The file is removed
						after its retention period. The request stays in the audit log.
					</p>
					<Button
						onClick={() => void startExport(selected)}
						disabled={selected.length === 0 || request.isPending}
					>
						<HugeiconsIcon icon={Download04Icon} strokeWidth={2} data-icon="inline-start" />
						{request.isPending ? "Starting…" : "Start export"}
					</Button>
					{error ? (
						<p role="alert" className="text-destructive text-sm">
							{error}
						</p>
					) : null}
				</CardFooter>
			</Card>

			<div className="flex flex-col gap-3">
				<div className="flex flex-wrap items-baseline justify-between gap-2">
					<h2 className="font-medium">Recent exports</h2>
					<span className="text-muted-foreground text-xs">
						Updates automatically while a bundle is building
					</span>
				</div>
				{list.isError ? (
					<p role="alert" className="text-destructive text-sm">
						Exports could not be loaded.
					</p>
				) : list.isPending ? (
					<Skeleton className="h-32 w-full" />
				) : bundles.length === 0 ? (
					<Empty className="border">
						<EmptyHeader>
							<EmptyMedia variant="icon">
								<HugeiconsIcon icon={FolderLibraryIcon} strokeWidth={2} />
							</EmptyMedia>
							<EmptyTitle>No exports yet</EmptyTitle>
							<EmptyDescription>
								Choose data sets above and start your first export.
							</EmptyDescription>
						</EmptyHeader>
					</Empty>
				) : (
					<>
						<div className="hidden rounded-lg border md:block">
							<Table>
								<TableHeader>
									<TableRow>
										<TableHead>Requested</TableHead>
										<TableHead>Data sets</TableHead>
										<TableHead>Status</TableHead>
										<TableHead>Size</TableHead>
										<TableHead>Available until</TableHead>
										<TableHead className="text-right">File</TableHead>
									</TableRow>
								</TableHeader>
								<TableBody>
									{bundles.map(bundle => (
										<TableRow key={bundle.id}>
											<TableCell className="whitespace-nowrap">
												{formatWhen(bundle.createdAt)}
											</TableCell>
											<TableCell
												className="max-w-xs truncate"
												title={datasetNames(bundle.datasets)}
											>
												{datasetNames(bundle.datasets)}
											</TableCell>
											<TableCell>
												<StatusBadge bundle={bundle} />
											</TableCell>
											<TableCell>{formatBytes(bundle.byteSize)}</TableCell>
											<TableCell className="whitespace-nowrap">
												{bundle.expiresAt ? (
													<>
														<div className="font-medium">{formatDayTime(bundle.expiresAt).day}</div>
														<div className="text-muted-foreground text-xs">
															{bundle.status === "expired"
																? "file removed"
																: expiresIn(bundle.expiresAt, now)}
														</div>
													</>
												) : (
													"—"
												)}
											</TableCell>
											<TableCell>
												<BundleActions
													bundle={bundle}
													onDetails={() => setDetailsId(bundle.id)}
													onError={setError}
												/>
											</TableCell>
										</TableRow>
									))}
								</TableBody>
							</Table>
						</div>
						<ul className="flex flex-col gap-2 md:hidden">
							{bundles.map(bundle => (
								<li key={bundle.id} className="flex flex-col gap-2 rounded-lg border p-3">
									<div className="flex items-center justify-between gap-2">
										<StatusBadge bundle={bundle} />
										<span className="text-muted-foreground text-xs">
											{formatBytes(bundle.byteSize)}
										</span>
									</div>
									<p className="text-sm">{datasetNames(bundle.datasets)}</p>
									<p className="text-muted-foreground text-xs">
										Requested {formatWhen(bundle.createdAt)}
									</p>
									<BundleActions
										bundle={bundle}
										onDetails={() => setDetailsId(bundle.id)}
										onError={setError}
									/>
								</li>
							))}
						</ul>
					</>
				)}
			</div>

			<DetailsSheet
				bundle={details}
				onClose={() => setDetailsId(null)}
				onRestart={datasets => void startExport(datasets)}
				onError={setError}
			/>
		</section>
	)
}
