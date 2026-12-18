import { cn } from "@/core/lib/utils"

export type DiffLine = { kind: "added" | "removed" | "context"; text: string }

const PREFIX = { added: "+ ", removed: "- ", context: "  " } as const

const TONE = {
	added: "text-[#7ee2a0]",
	removed: "text-[#ff9b8a]",
	context: "text-white/60",
} as const

/** Dark block that lists removed lines with "-" and added lines with "+", as in the mockups. */
export function DiffBlock({
	lines,
	label,
	className,
}: {
	lines: DiffLine[]
	/** Name for assistive technology, for example "Changes". */
	label: string
	className?: string
}) {
	return (
		<pre
			aria-label={label}
			tabIndex={0}
			data-slot="diff-block"
			className={cn(
				"focus-visible:ring-ring/50 max-h-96 overflow-auto rounded-xl bg-[#061746] px-4 py-3.5 font-mono text-[13px] leading-relaxed focus-visible:ring-3 focus-visible:outline-none",
				className
			)}
		>
			{lines.map((line, index) => (
				<code
					key={index}
					data-kind={line.kind}
					className={cn("block whitespace-pre", TONE[line.kind])}
				>
					{PREFIX[line.kind]}
					{line.text}
				</code>
			))}
		</pre>
	)
}
