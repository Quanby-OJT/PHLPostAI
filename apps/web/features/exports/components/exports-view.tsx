"use client"

import { useState } from "react"
import { FolderLibraryIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import {
	EXPORT_DATASET_LABELS,
	EXPORT_DATASETS,
	type ExportBundle,
	type ExportDataset,
} from "@repo/contracts"

import { PageHeader } from "@/core/components/page-header"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import { Checkbox } from "@/core/components/ui/checkbox"
import {
	Empty,
	EmptyDescription,
	EmptyHeader,
	EmptyMedia,
	EmptyTitle,
} from "@/core/components/ui/empty"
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
	datasetNames,
	exportStatusLabel,
	formatBytes,
} from "@/features/exports/lib/export-status"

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

function BundleRow({
	bundle,
	onError,
}: {
	bundle: ExportBundle
	onError: (message: string) => void
}) {
	const download = useDownloadExportBundle()
	const downloading = download.isPending && download.variables?.id === bundle.id
	const now = new Date()

	function handleDownload() {
		download.mutate(bundle, {
			onError: error => {
				onError(error instanceof Error ? error.message : "The export could not be downloaded.")
			},
		})
	}

	return (
		<TableRow>
			<TableCell className="whitespace-nowrap">{formatWhen(bundle.createdAt)}</TableCell>
			<TableCell>{datasetNames(bundle.datasets)}</TableCell>
			<TableCell>
				<Badge variant={bundle.status === "failed" ? "destructive" : "outline"}>
					{exportStatusLabel(bundle.status)}
				</Badge>
			</TableCell>
			<TableCell className="font-mono text-xs" title={bundle.checksum ?? undefined}>
				{bundle.checksum ? `${bundle.checksum.slice(0, 16)}…` : "—"}
			</TableCell>
			<TableCell>{formatBytes(bundle.byteSize)}</TableCell>
			<TableCell className="whitespace-nowrap">{formatWhen(bundle.expiresAt)}</TableCell>
			<TableCell className="text-right">
				{canDownload(bundle, now) ? (
					<Button size="sm" onClick={handleDownload} disabled={downloading}>
						{downloading ? "Downloading…" : "Download"}
					</Button>
				) : (
					<span className="text-muted-foreground text-sm">
						{bundle.status === "expired"
							? "File removed"
							: bundle.status === "failed"
								? "Not built"
								: "—"}
					</span>
				)}
			</TableCell>
		</TableRow>
	)
}

export function ExportsView({ canExport }: { canExport: boolean }) {
	const [selected, setSelected] = useState<ExportDataset[]>([...EXPORT_DATASETS])
	const [error, setError] = useState<string | null>(null)
	const list = useExportBundles(canExport)
	const request = useRequestExportBundle()

	if (!canExport) return <NoAccess />

	function toggle(dataset: ExportDataset, checked: boolean) {
		setSelected(current =>
			checked ? [...current, dataset] : current.filter(item => item !== dataset)
		)
	}

	async function handleStart() {
		setError(null)
		try {
			await request.mutateAsync({
				datasets: EXPORT_DATASETS.filter(item => selected.includes(item)),
			})
		} catch (requestError) {
			setError(
				requestError instanceof Error ? requestError.message : "The export could not be started."
			)
		}
	}

	return (
		<section className="flex w-full max-w-6xl flex-col gap-6">
			<PageHeader
				icon={FolderLibraryIcon}
				title="Data exports"
				description="Build a downloadable bundle of PHLPost's data, knowledge, settings and logs in open formats. Each request is audited."
			/>

			<div className="flex flex-col gap-3 rounded-lg border p-4">
				<h2 className="font-medium">What to include</h2>
				<div className="grid gap-3 sm:grid-cols-2">
					{EXPORT_DATASETS.map(dataset => (
						<label key={dataset} className="flex items-center gap-2 text-sm">
							<Checkbox
								checked={selected.includes(dataset)}
								onCheckedChange={checked => toggle(dataset, checked === true)}
								aria-label={EXPORT_DATASET_LABELS[dataset]}
							/>
							{EXPORT_DATASET_LABELS[dataset]}
						</label>
					))}
				</div>
				<p className="text-muted-foreground text-sm">
					Conversation text is exported as stored, already masked. The bundle is built in the
					background; the file is removed after its retention period and the request record stays in
					the audit log.
				</p>
				<div>
					<Button onClick={handleStart} disabled={selected.length === 0 || request.isPending}>
						{request.isPending ? "Starting…" : "Start export"}
					</Button>
				</div>
				{error ? (
					<p role="alert" className="text-destructive text-sm">
						{error}
					</p>
				) : null}
			</div>

			<div className="flex flex-col gap-3">
				<h2 className="font-medium">Recent exports</h2>
				{list.isError ? (
					<p role="alert" className="text-destructive text-sm">
						Exports could not be loaded.
					</p>
				) : (
					<Table>
						<TableHeader>
							<TableRow>
								<TableHead>Requested</TableHead>
								<TableHead>Data sets</TableHead>
								<TableHead>Status</TableHead>
								<TableHead>Checksum (SHA-256)</TableHead>
								<TableHead>Size</TableHead>
								<TableHead>Available until</TableHead>
								<TableHead className="text-right">File</TableHead>
							</TableRow>
						</TableHeader>
						<TableBody>
							{list.isPending ? (
								<TableRow>
									<TableCell colSpan={7} className="text-muted-foreground text-center">
										Loading exports…
									</TableCell>
								</TableRow>
							) : list.data?.bundles.length ? (
								list.data.bundles.map(bundle => (
									<BundleRow key={bundle.id} bundle={bundle} onError={setError} />
								))
							) : (
								<TableRow>
									<TableCell colSpan={7} className="text-muted-foreground text-center">
										No exports yet.
									</TableCell>
								</TableRow>
							)}
						</TableBody>
					</Table>
				)}
			</div>
		</section>
	)
}
