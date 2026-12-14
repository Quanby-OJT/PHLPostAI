"use client"

import { useState, type FormEvent } from "react"
import {
	ArrowRight01Icon,
	BubbleChatIcon,
	Calendar03Icon,
	Copy01Icon,
	FilterHorizontalIcon,
	LinkSquare02Icon,
	LockIcon,
	Search01Icon,
	SecurityCheckIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import type { DateRange } from "react-day-picker"
import { toast } from "sonner"

import type { AnswerProvenance, TranscriptMessage, TranscriptSearch } from "@repo/contracts"

import { PageHeader } from "@/core/components/page-header"
import {
	Accordion,
	AccordionContent,
	AccordionItem,
	AccordionTrigger,
} from "@/core/components/ui/accordion"
import { Avatar, AvatarFallback } from "@/core/components/ui/avatar"
import { Badge } from "@/core/components/ui/badge"
import { Bubble, BubbleContent } from "@/core/components/ui/bubble"
import { Button } from "@/core/components/ui/button"
import { Calendar } from "@/core/components/ui/calendar"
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
import { Message, MessageAvatar, MessageContent, MessageHeader } from "@/core/components/ui/message"
import { Popover, PopoverContent, PopoverTrigger } from "@/core/components/ui/popover"
import { Progress } from "@/core/components/ui/progress"
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/core/components/ui/select"
import {
	Sheet,
	SheetContent,
	SheetDescription,
	SheetHeader,
	SheetTitle,
} from "@/core/components/ui/sheet"
import { Skeleton } from "@/core/components/ui/skeleton"
import { Switch } from "@/core/components/ui/switch"
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/core/components/ui/table"
import { useIsMobile } from "@/core/hooks/use-mobile"
import { useRetentionPreview, useSetLegalHold } from "@/features/retention/api/retention.hooks"
import {
	isTranscriptPermissionError,
	useTranscript,
	useTranscriptSearch,
} from "@/features/transcripts/api/transcripts.hooks"
import {
	activeTranscriptChips,
	countActiveFilters,
	EMPTY_TRANSCRIPT_FILTERS,
	formatConfidence,
	formatDayTime,
	fromIsoDate,
	LANGUAGE_LABELS,
	languageLabel,
	OUTCOME_LABELS,
	outcomeDotClass,
	outcomeLabel,
	removeTranscriptChip,
	shortId,
	toIsoDate,
	toTranscriptSearch,
	TRANSCRIPT_PAGE_SIZE,
	type TranscriptFilterForm,
} from "@/features/transcripts/lib/transcript-filters"

const ANY = "any"

const DATE_FORMAT: Intl.DateTimeFormatOptions = { month: "short", day: "numeric", year: "numeric" }

function NoAccess() {
	return (
		<section className="flex w-full max-w-6xl flex-col gap-6">
			<PageHeader
				icon={BubbleChatIcon}
				title="Transcripts"
				description="Review conversations and how each answer was produced."
			/>
			<Empty className="border">
				<EmptyHeader>
					<EmptyMedia variant="icon">
						<HugeiconsIcon icon={BubbleChatIcon} strokeWidth={2} />
					</EmptyMedia>
					<EmptyTitle>No access</EmptyTitle>
					<EmptyDescription>
						You do not have permission to view transcripts (requires
						conversations.transcripts.view). Ask an administrator for access.
					</EmptyDescription>
				</EmptyHeader>
			</Empty>
		</section>
	)
}

function ProvenanceSummary({ provenance }: Readonly<{ provenance: AnswerProvenance }>) {
	const grounded = provenance.groundednessResult?.grounded
	return (
		<span className="flex flex-wrap gap-1.5">
			<Badge variant="secondary">
				{provenance.confidence === null
					? "Confidence not recorded"
					: `${formatConfidence(provenance.confidence)} confidence`}
			</Badge>
			{typeof grounded === "boolean" ? (
				<Badge variant="secondary">{grounded ? "Grounded" : "Not grounded"}</Badge>
			) : null}
			{provenance.sources.length > 0 ? (
				<Badge variant="secondary">
					{provenance.sources.length} {provenance.sources.length === 1 ? "source" : "sources"}
				</Badge>
			) : null}
			{provenance.toolResults.length > 0 ? (
				<Badge variant="secondary">
					{provenance.toolResults.length} tool{" "}
					{provenance.toolResults.length === 1 ? "call" : "calls"}
				</Badge>
			) : null}
		</span>
	)
}

function ProvenancePanel({ provenance }: Readonly<{ provenance: AnswerProvenance }>) {
	const grounded = provenance.groundednessResult?.grounded
	return (
		<div className="flex flex-col gap-4 text-sm">
			<div className="flex flex-col gap-1.5">
				<div className="flex items-center justify-between">
					<span className="text-muted-foreground text-xs">Confidence</span>
					<span className="font-medium">{formatConfidence(provenance.confidence)}</span>
				</div>
				<Progress
					value={provenance.confidence === null ? 0 : Math.round(provenance.confidence * 100)}
				/>
			</div>
			<dl className="grid grid-cols-2 gap-3">
				<div>
					<dt className="text-muted-foreground text-xs">Grounded</dt>
					<dd className="font-medium">
						{typeof grounded === "boolean" ? (grounded ? "Yes" : "No") : "Not recorded"}
					</dd>
				</div>
				<div>
					<dt className="text-muted-foreground text-xs">Retrieval score</dt>
					<dd className="font-medium">
						{provenance.retrievalScore === null
							? "Not recorded"
							: provenance.retrievalScore.toFixed(2)}
					</dd>
				</div>
				<div>
					<dt className="text-muted-foreground text-xs">Model</dt>
					<dd className="font-medium">{provenance.modelUsed ?? "Not recorded"}</dd>
				</div>
				<div>
					<dt className="text-muted-foreground text-xs">Provider</dt>
					<dd className="font-medium">{provenance.provider ?? "Not recorded"}</dd>
				</div>
			</dl>
			<div className="flex flex-col gap-1.5">
				<span className="text-muted-foreground text-xs">Sources used</span>
				{provenance.sources.length === 0 ? (
					<span className="text-muted-foreground">No sources</span>
				) : (
					<ul className="flex flex-col gap-1.5">
						{provenance.sources.map(source => (
							<li key={source.chunkId} className="rounded-lg border px-3 py-2">
								<div className="font-medium">{source.source ?? "Unknown source"}</div>
								<div className="text-muted-foreground text-xs">
									{[source.section, source.page ? `page ${source.page}` : null]
										.filter(Boolean)
										.join(", ") || "No section recorded"}
								</div>
							</li>
						))}
					</ul>
				)}
			</div>
			<div className="flex flex-col gap-1.5">
				<span className="text-muted-foreground text-xs">Tool result</span>
				{provenance.toolResults.length === 0 ? (
					<span className="text-muted-foreground">No tool used</span>
				) : (
					<ul className="flex flex-col gap-1">
						{provenance.toolResults.map((result, index) => (
							<li key={`${result.connectorCode}-${index}`}>
								{result.connectorCode}: {result.outcome}
								{result.statusCode ? ` (${result.statusCode})` : ""}, {result.latencyMs} ms
							</li>
						))}
					</ul>
				)}
			</div>
			<div>
				{provenance.traceId === null ? (
					<span className="text-muted-foreground">No trace recorded</span>
				) : provenance.traceUrl ? (
					<Button
						variant="outline"
						size="sm"
						render={<a href={provenance.traceUrl} target="_blank" rel="noopener noreferrer" />}
						nativeButton={false}
					>
						Open trace {shortId(provenance.traceId)}
						<HugeiconsIcon icon={LinkSquare02Icon} strokeWidth={2} data-icon="inline-end" />
					</Button>
				) : (
					<span className="break-all">
						{provenance.traceId}{" "}
						<span className="text-muted-foreground">(no trace viewer configured)</span>
					</span>
				)}
			</div>
		</div>
	)
}

function MessageView({ message }: Readonly<{ message: TranscriptMessage }>) {
	const fromCustomer = !["assistant", "agent", "system", "ai"].includes(message.sender)
	const { time } = formatDayTime(message.createdAt)
	return (
		<li>
			<Message align={fromCustomer ? "start" : "end"}>
				<MessageAvatar className="self-start">
					<Avatar>
						<AvatarFallback className={fromCustomer ? "" : "bg-primary/10 text-primary"}>
							{fromCustomer ? "C" : "AI"}
						</AvatarFallback>
					</Avatar>
				</MessageAvatar>
				<MessageContent>
					<MessageHeader className="flex-wrap gap-1.5 group-data-[align=end]/message:justify-end">
						<span className="text-foreground font-semibold">
							{fromCustomer ? "Customer" : "AI assistant"}
						</span>
						<span>{time}</span>
						{message.answerKind ? (
							<Badge variant="outline" className="capitalize">
								{message.answerKind}
							</Badge>
						) : null}
						{message.language ? (
							<Badge variant="secondary">{message.language.toUpperCase()}</Badge>
						) : null}
						{message.inquiryCategory ? (
							<Badge variant="secondary">{message.inquiryCategory}</Badge>
						) : null}
					</MessageHeader>
					<Bubble
						variant={fromCustomer ? "muted" : "outline"}
						align={fromCustomer ? "start" : "end"}
					>
						<BubbleContent className="whitespace-pre-wrap">{message.content}</BubbleContent>
					</Bubble>
					{message.provenance ? (
						<Accordion className="w-full rounded-lg border">
							<AccordionItem value="provenance" className="border-0">
								<AccordionTrigger className="px-3">
									<span className="flex flex-col items-start gap-1.5">
										<span className="font-medium">How this answer was produced</span>
										<ProvenanceSummary provenance={message.provenance} />
									</span>
								</AccordionTrigger>
								<AccordionContent className="border-t px-3 pt-3">
									<ProvenancePanel provenance={message.provenance} />
								</AccordionContent>
							</AccordionItem>
						</Accordion>
					) : null}
				</MessageContent>
			</Message>
		</li>
	)
}

/**
 * ADM-5: the legal-hold switch. Needs settings.retention.manage, so it only renders for people
 * who can read the retention preview. Whether a conversation is held comes from the transcript
 * itself (`legalHold`), which the API returns only to people with that permission (everyone else
 * sees no lock). A toggle made here is remembered until the list is fetched again.
 */
function LegalHoldCard({
	id,
	held,
	onChanged,
}: Readonly<{ id: string; held: boolean; onChanged: (held: boolean) => void }>) {
	const setHold = useSetLegalHold()
	return (
		<div className="flex items-start justify-between gap-4 rounded-lg border p-4">
			<div className="flex flex-col gap-1">
				<div className="flex items-center gap-2 text-sm font-medium">
					<HugeiconsIcon icon={LockIcon} strokeWidth={2} className="size-4" />
					Legal hold
				</div>
				<p className="text-muted-foreground text-xs">
					While on, retention never anonymizes this conversation. Turning it on or off is audited.
				</p>
			</div>
			<Switch
				aria-label="Legal hold"
				checked={held}
				disabled={setHold.isPending}
				onCheckedChange={next =>
					setHold.mutate(
						{ id, held: next },
						{
							onSuccess: data => {
								onChanged(data.legalHold)
								toast.success(data.legalHold ? "Legal hold turned on" : "Legal hold released")
							},
							onError: error =>
								toast.error(
									error instanceof Error ? error.message : "Could not change the legal hold"
								),
						}
					)
				}
			/>
		</div>
	)
}

function dateRangeLabel(form: TranscriptFilterForm): string {
	const from = fromIsoDate(form.from)
	const to = fromIsoDate(form.to)
	if (!from && !to) return "Any date"
	const fmt = (date: Date) => date.toLocaleDateString("en-PH", DATE_FORMAT)
	if (from && to) return `${fmt(from)} to ${fmt(to)}`
	return from ? `From ${fmt(from)}` : `Until ${fmt(to as Date)}`
}

export function TranscriptsView({
	hasAccess,
	initialReference,
}: Readonly<{ hasAccess: boolean; initialReference?: string }>) {
	const [form, setForm] = useState<TranscriptFilterForm>({
		...EMPTY_TRANSCRIPT_FILTERS,
		reference: initialReference ?? "",
	})
	const initialSearch = initialReference
		? toTranscriptSearch({ ...EMPTY_TRANSCRIPT_FILTERS, reference: initialReference }, 1)
		: null
	const [applied, setApplied] = useState<TranscriptSearch | null>(
		initialSearch?.ok ? initialSearch.input : null
	)
	const [formError, setFormError] = useState<string | null>(null)
	const [selectedId, setSelectedId] = useState<string | null>(null)
	const [filtersOpen, setFiltersOpen] = useState(false)
	const isMobile = useIsMobile()
	// Held state changed in this visit, keyed by conversation id (until the transcript is refetched).
	const [localHold, setLocalHold] = useState<Record<string, boolean>>({})

	const search = useTranscriptSearch(hasAccess ? applied : null)
	const detail = useTranscript(hasAccess ? selectedId : null)
	// Present only for people who hold settings.retention.manage; a 403 simply hides the hold UI.
	const retention = useRetentionPreview(hasAccess)
	const canHold = retention.isSuccess
	const isHeld = (id: string) =>
		localHold[id] ??
		(detail.data?.id === id
			? (detail.data.legalHold ?? false)
			: (search.data?.rows.find(row => row.id === id)?.legalHold ?? false))

	if (!hasAccess || (search.isError && isTranscriptPermissionError(search.error))) {
		return <NoAccess />
	}

	function runSearch(next: TranscriptFilterForm) {
		const result = toTranscriptSearch(next, 1)
		if (!result.ok) {
			setFormError(result.error)
			return false
		}
		setFormError(null)
		setApplied(result.input)
		return true
	}

	function apply(event: FormEvent<HTMLFormElement>) {
		event.preventDefault()
		if (runSearch(form)) setFiltersOpen(false)
	}

	function clearFilters() {
		setForm(EMPTY_TRANSCRIPT_FILTERS)
		setFormError(null)
		setApplied(null)
	}

	function changePage(page: number) {
		if (!applied) return
		setApplied({ ...applied, page })
	}

	const pageCount = search.data
		? Math.max(1, Math.ceil(search.data.total / TRANSCRIPT_PAGE_SIZE))
		: 1
	const currentPage = applied?.page ?? 1
	const activeFilters = countActiveFilters(form)

	const range: DateRange | undefined =
		form.from || form.to ? { from: fromIsoDate(form.from), to: fromIsoDate(form.to) } : undefined

	const filterFields = (
		<div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1.3fr_1.5fr_1fr_1fr_1.2fr]">
			<Field>
				<FieldLabel htmlFor="transcript-reference">Reference</FieldLabel>
				<Input
					id="transcript-reference"
					placeholder="Conversation or trace id"
					value={form.reference}
					onChange={event => setForm({ ...form, reference: event.target.value })}
				/>
			</Field>
			<Field>
				<FieldLabel>Date range</FieldLabel>
				<Popover>
					<PopoverTrigger
						render={<Button variant="outline" className="w-full justify-start font-normal" />}
					>
						<HugeiconsIcon icon={Calendar03Icon} strokeWidth={2} data-icon="inline-start" />
						{dateRangeLabel(form)}
					</PopoverTrigger>
					<PopoverContent className="w-auto p-0" align="start">
						<Calendar
							mode="range"
							numberOfMonths={isMobile ? 1 : 2}
							selected={range}
							onSelect={next =>
								setForm({
									...form,
									from: next?.from ? toIsoDate(next.from) : "",
									to: next?.to ? toIsoDate(next.to) : "",
								})
							}
						/>
					</PopoverContent>
				</Popover>
			</Field>
			<Field>
				<FieldLabel htmlFor="transcript-category">Category</FieldLabel>
				<Input
					id="transcript-category"
					placeholder="e.g. rates"
					value={form.category}
					onChange={event => setForm({ ...form, category: event.target.value })}
				/>
			</Field>
			<Field>
				<FieldLabel>Language</FieldLabel>
				<Select
					value={form.language || ANY}
					onValueChange={value =>
						setForm({ ...form, language: value === ANY || !value ? "" : value })
					}
				>
					<SelectTrigger aria-label="Language" className="w-full">
						<SelectValue>
							{form.language ? (LANGUAGE_LABELS[form.language] ?? form.language) : "Any language"}
						</SelectValue>
					</SelectTrigger>
					<SelectContent>
						<SelectItem value={ANY}>Any language</SelectItem>
						{Object.entries(LANGUAGE_LABELS).map(([code, label]) => (
							<SelectItem key={code} value={code}>
								{label}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
			</Field>
			<Field>
				<FieldLabel>Outcome</FieldLabel>
				<Select
					value={form.outcome || ANY}
					onValueChange={value =>
						setForm({ ...form, outcome: value === ANY || !value ? "" : value })
					}
				>
					<SelectTrigger aria-label="Outcome" className="w-full">
						<SelectValue>{form.outcome ? outcomeLabel(form.outcome) : "Any outcome"}</SelectValue>
					</SelectTrigger>
					<SelectContent>
						<SelectItem value={ANY}>Any outcome</SelectItem>
						{Object.entries(OUTCOME_LABELS).map(([code, label]) => (
							<SelectItem key={code} value={code}>
								{label}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
			</Field>
		</div>
	)

	return (
		<section className="flex w-full max-w-6xl flex-col gap-6">
			<PageHeader
				icon={BubbleChatIcon}
				title="Transcripts"
				description="Search conversations and see how each answer was produced. Personal data is masked."
			/>

			{isMobile ? (
				<>
					<div className="flex items-center gap-2">
						<Button variant="outline" className="flex-1" onClick={() => setFiltersOpen(true)}>
							<HugeiconsIcon icon={FilterHorizontalIcon} strokeWidth={2} data-icon="inline-start" />
							Filters{activeFilters > 0 ? ` (${activeFilters})` : ""}
						</Button>
						{activeFilters > 0 ? (
							<Button variant="ghost" onClick={clearFilters}>
								Clear
							</Button>
						) : null}
					</div>
					<Drawer open={filtersOpen} onOpenChange={setFiltersOpen}>
						<DrawerContent>
							<DrawerHeader className="group-data-[vaul-drawer-direction=bottom]/drawer-content:text-left">
								<DrawerTitle>Filters</DrawerTitle>
								<DrawerDescription>Only the filters you set are applied.</DrawerDescription>
							</DrawerHeader>
							<form
								id="transcript-filters-mobile"
								onSubmit={apply}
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
								<Button type="submit" form="transcript-filters-mobile">
									Search
								</Button>
								<Button variant="outline" onClick={clearFilters}>
									Clear filters
								</Button>
							</DrawerFooter>
						</DrawerContent>
					</Drawer>
				</>
			) : (
				<form onSubmit={apply} className="flex flex-col gap-3" aria-label="Transcript filters">
					{filterFields}
					<div className="flex flex-wrap items-center justify-end gap-2">
						{formError ? (
							<p role="alert" className="text-destructive mr-auto text-sm">
								{formError}
							</p>
						) : null}
						{activeFilters > 0 ? (
							<Button type="button" variant="ghost" onClick={clearFilters}>
								Reset
							</Button>
						) : null}
						<Button type="submit">
							<HugeiconsIcon icon={Search01Icon} strokeWidth={2} data-icon="inline-start" />
							Search
						</Button>
					</div>
				</form>
			)}

			{applied !== null && activeFilters > 0 ? (
				<div className="flex flex-wrap items-center gap-2">
					{activeTranscriptChips(form).map(chip => (
						<Badge key={chip.key} variant="secondary" className="gap-1 pr-1">
							{chip.label}
							<button
								type="button"
								aria-label={`Remove filter ${chip.label}`}
								className="hover:text-destructive px-1"
								onClick={() => {
									const next = removeTranscriptChip(form, chip.key)
									setForm(next)
									runSearch(next)
								}}
							>
								×
							</button>
						</Badge>
					))}
					<Button variant="ghost" size="xs" onClick={clearFilters}>
						Clear all
					</Button>
				</div>
			) : null}

			{applied === null ? (
				<Empty className="border">
					<EmptyHeader>
						<EmptyMedia variant="icon">
							<HugeiconsIcon icon={Search01Icon} strokeWidth={2} />
						</EmptyMedia>
						<EmptyTitle>Search to list conversations</EmptyTitle>
						<EmptyDescription>
							Set any filters, or leave them empty, and choose Search.
						</EmptyDescription>
					</EmptyHeader>
				</Empty>
			) : search.isPending ? (
				<Skeleton className="h-40 w-full" />
			) : search.isError ? (
				<p role="alert" className="text-destructive text-sm">
					{search.error.message}
				</p>
			) : search.data.rows.length === 0 ? (
				<Empty className="border">
					<EmptyHeader>
						<EmptyMedia variant="icon">
							<HugeiconsIcon icon={BubbleChatIcon} strokeWidth={2} />
						</EmptyMedia>
						<EmptyTitle>No conversations match</EmptyTitle>
						<EmptyDescription>Try a wider date range or remove a filter.</EmptyDescription>
					</EmptyHeader>
					<Button variant="outline" onClick={clearFilters}>
						Clear filters
					</Button>
				</Empty>
			) : (
				<div className="flex flex-col gap-3">
					{isMobile ? (
						<ul className="flex flex-col gap-2">
							{search.data.rows.map(row => (
								<li key={row.id}>
									<button
										type="button"
										onClick={() => setSelectedId(row.id)}
										className="hover:bg-muted/50 flex w-full flex-col gap-1.5 rounded-lg border p-3 text-left"
									>
										<div className="flex items-center justify-between gap-2">
											<Badge variant="secondary">{outcomeLabel(row.status)}</Badge>
											{isHeld(row.id) ? (
												<HugeiconsIcon
													icon={LockIcon}
													strokeWidth={2}
													className="size-4"
													aria-label="On legal hold"
												/>
											) : null}
										</div>
										<p className="line-clamp-2 text-sm">{row.preview}</p>
										<p className="text-muted-foreground text-xs">
											{new Date(row.createdAt).toLocaleString("en-PH", { timeZone: "Asia/Manila" })}{" "}
											· {row.messageCount} messages · {languageLabel(row.language)}
										</p>
									</button>
								</li>
							))}
						</ul>
					) : (
						<div className="rounded-lg border">
							<Table>
								<TableHeader>
									<TableRow>
										<TableHead>When (Manila)</TableHead>
										<TableHead>Outcome</TableHead>
										<TableHead>Category</TableHead>
										<TableHead>Lang</TableHead>
										<TableHead>Msgs</TableHead>
										<TableHead>First question (masked)</TableHead>
										<TableHead className="w-8" />
									</TableRow>
								</TableHeader>
								<TableBody>
									{search.data.rows.map(row => {
										const when = formatDayTime(row.createdAt)
										return (
											<TableRow
												key={row.id}
												data-state={selectedId === row.id ? "selected" : undefined}
												className="cursor-pointer"
												onClick={() => setSelectedId(row.id)}
											>
												<TableCell className="whitespace-nowrap">
													<div className="font-medium">{when.day}</div>
													<div className="text-muted-foreground text-xs">{when.time}</div>
												</TableCell>
												<TableCell>
													<div className="flex items-center gap-1.5">
														<Badge variant="outline" className="gap-1.5">
															<span
																aria-hidden="true"
																className={`size-1.5 rounded-full ${outcomeDotClass(row.status)}`}
															/>
															{outcomeLabel(row.status)}
														</Badge>
														{isHeld(row.id) ? (
															<HugeiconsIcon
																icon={LockIcon}
																strokeWidth={2}
																className="text-muted-foreground size-3.5"
																aria-label="On legal hold"
															/>
														) : null}
													</div>
												</TableCell>
												<TableCell>{row.category ?? "—"}</TableCell>
												<TableCell>
													{row.language ? (
														<Badge variant="secondary">{row.language.toUpperCase()}</Badge>
													) : (
														"—"
													)}
												</TableCell>
												<TableCell>{row.messageCount}</TableCell>
												<TableCell className="max-w-xs truncate">{row.preview}</TableCell>
												<TableCell>
													<HugeiconsIcon
														icon={ArrowRight01Icon}
														strokeWidth={2}
														className="text-muted-foreground size-4"
													/>
												</TableCell>
											</TableRow>
										)
									})}
								</TableBody>
							</Table>
						</div>
					)}
					<div className="flex flex-wrap items-center justify-between gap-2 text-sm">
						<span className="text-muted-foreground">
							Showing {(currentPage - 1) * TRANSCRIPT_PAGE_SIZE + 1}–
							{Math.min(currentPage * TRANSCRIPT_PAGE_SIZE, search.data.total)} of{" "}
							{search.data.total} conversations · Page {currentPage} of {pageCount}
						</span>
						<div className="flex gap-2">
							<Button
								variant="outline"
								size="sm"
								disabled={currentPage <= 1}
								onClick={() => changePage(currentPage - 1)}
							>
								Previous
							</Button>
							<Button
								variant="outline"
								size="sm"
								disabled={currentPage >= pageCount}
								onClick={() => changePage(currentPage + 1)}
							>
								Next
							</Button>
						</div>
					</div>
				</div>
			)}

			<Sheet open={selectedId !== null} onOpenChange={open => !open && setSelectedId(null)}>
				<SheetContent className="w-full sm:max-w-2xl">
					<SheetHeader>
						<SheetTitle className="flex items-center gap-2">
							Conversation
							{selectedId && isHeld(selectedId) ? (
								<Badge variant="outline">
									<HugeiconsIcon icon={LockIcon} strokeWidth={2} data-icon="inline-start" />
									On legal hold
								</Badge>
							) : null}
						</SheetTitle>
						{selectedId ? (
							<SheetDescription className="flex items-center gap-1 font-mono text-xs">
								{shortId(selectedId)}
								<Button
									variant="ghost"
									size="icon-xs"
									aria-label="Copy conversation id"
									onClick={() => {
										void navigator.clipboard
											.writeText(selectedId)
											.then(() => toast.success("Conversation id copied"))
											.catch(() => toast.error("Could not copy the id"))
									}}
								>
									<HugeiconsIcon icon={Copy01Icon} strokeWidth={2} />
								</Button>
							</SheetDescription>
						) : null}
						{detail.data ? (
							<div className="flex flex-wrap items-center gap-1.5">
								<Badge variant="outline" className="gap-1.5">
									<span
										aria-hidden="true"
										className={`size-1.5 rounded-full ${outcomeDotClass(detail.data.status)}`}
									/>
									{outcomeLabel(detail.data.status)}
								</Badge>
								{detail.data.channelCode ? (
									<Badge variant="outline">{detail.data.channelCode}</Badge>
								) : null}
								<Badge variant="outline">
									{formatDayTime(detail.data.createdAt).day},{" "}
									{formatDayTime(detail.data.createdAt).time}
								</Badge>
							</div>
						) : null}
					</SheetHeader>
					<div className="flex flex-col gap-4 overflow-y-auto px-4 pb-4">
						{selectedId && canHold ? (
							<LegalHoldCard
								id={selectedId}
								held={isHeld(selectedId)}
								onChanged={next => setLocalHold(current => ({ ...current, [selectedId]: next }))}
							/>
						) : null}
						<p className="text-muted-foreground bg-muted/40 flex items-center gap-2 rounded-lg border px-3 py-2 text-xs">
							<HugeiconsIcon icon={SecurityCheckIcon} strokeWidth={2} className="size-4" />
							Personal data is masked. Times are shown in Manila time.
						</p>
						{detail.isPending ? (
							<Skeleton className="h-40 w-full" />
						) : detail.isError ? (
							<p role="alert" className="text-destructive text-sm">
								{detail.error.message}
							</p>
						) : (
							<ol className="flex flex-col gap-6">
								{detail.data.messages.map(message => (
									<MessageView key={message.id} message={message} />
								))}
							</ol>
						)}
					</div>
				</SheetContent>
			</Sheet>
		</section>
	)
}
