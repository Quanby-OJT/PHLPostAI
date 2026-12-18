"use client"

import * as React from "react"
import { FileUploadIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { cn } from "@/core/lib/utils"

type DropzoneProps = {
	/** Bold line, for example "Drop a PDF here or choose a file". */
	title: React.ReactNode
	/** Quiet line under the title, for example "Up to 25 MB". */
	hint?: React.ReactNode
	/** Marks the zone as working and dims it. */
	busy?: boolean
	/** Slightly shorter zone, for use inside a smaller card. */
	compact?: boolean
	inputRef?: React.Ref<HTMLInputElement>
} & Omit<React.ComponentProps<"input">, "type" | "ref" | "title" | "children">

/**
 * Dashed drop area from the mockups. The real `<input type="file">` covers the whole zone,
 * so clicking, keyboard use and dropping a file all go through the browser's own handling.
 */
export function Dropzone({
	title,
	hint,
	busy,
	compact,
	inputRef,
	className,
	disabled,
	...inputProps
}: DropzoneProps) {
	const [dragging, setDragging] = React.useState(false)
	return (
		<div
			data-slot="dropzone"
			data-dragging={dragging || undefined}
			className={cn(
				"border-input bg-background hover:bg-accent/40 focus-within:border-ring focus-within:ring-ring/50 data-dragging:bg-accent data-dragging:border-primary relative flex flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed px-4 text-center transition-colors focus-within:ring-[3px]",
				compact ? "min-h-32 py-5" : "min-h-36 py-6",
				busy && "opacity-60",
				className
			)}
		>
			<HugeiconsIcon icon={FileUploadIcon} strokeWidth={2} className="text-primary size-6" />
			<p className="text-foreground text-sm font-bold">{title}</p>
			{hint ? <p className="text-muted-foreground text-xs">{hint}</p> : null}
			<input
				{...inputProps}
				ref={inputRef}
				type="file"
				disabled={disabled}
				onDragEnter={event => {
					setDragging(true)
					inputProps.onDragEnter?.(event)
				}}
				onDragLeave={event => {
					setDragging(false)
					inputProps.onDragLeave?.(event)
				}}
				onDrop={event => {
					setDragging(false)
					inputProps.onDrop?.(event)
				}}
				className="absolute inset-0 size-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
			/>
		</div>
	)
}
