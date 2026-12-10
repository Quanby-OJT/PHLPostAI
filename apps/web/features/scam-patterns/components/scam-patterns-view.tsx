"use client"

import { useState } from "react"
import Link from "next/link"

import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/core/components/ui/table"

import { useScamPatterns, useSetScamPatternActivation } from "../api/scam-patterns.hooks"

const displayDate = new Intl.DateTimeFormat("en-PH", {
	dateStyle: "medium",
	timeStyle: "short",
	timeZone: "Asia/Manila",
})

export function ScamPatternsView({ id }: { id?: string }) {
	const [page, setPage] = useState(1)
	const query = useScamPatterns(page, id)
	const activation = useSetScamPatternActivation()

	return (
		<section className="min-w-0 space-y-5">
			<h1 className="text-2xl font-semibold tracking-tight">Scam Patterns</h1>
			{id && (
				<Link
					href="/scam-patterns"
					className="text-primary text-sm font-medium underline decoration-current/40 underline-offset-4 hover:decoration-current focus-visible:outline-2 focus-visible:outline-offset-2"
				>
					View all scam patterns
				</Link>
			)}
			{query.isPending && (
				<p role="status" className="text-muted-foreground text-sm">
					Loading scam patterns…
				</p>
			)}
			{(query.error || activation.error) && (
				<p role="alert" className="text-destructive text-sm wrap-anywhere">
					{(query.error ?? activation.error)?.message}
				</p>
			)}
			{query.data?.patterns.length === 0 && (
				<p className="bg-card text-muted-foreground rounded-xl border p-5 text-sm">
					{id ? "Scam pattern not found." : "No scam patterns on this page."}
				</p>
			)}
			{query.data && query.data.patterns.length > 0 && (
				<div className="bg-card min-w-0 overflow-hidden rounded-xl border">
					<Table aria-label="Scam patterns">
						<TableHeader className="bg-muted/55">
							<TableRow>
								<TableHead>Pattern</TableHead>
								<TableHead>First seen</TableHead>
								<TableHead>Last seen</TableHead>
								<TableHead className="text-right">Matching submissions</TableHead>
								<TableHead>Status</TableHead>
								<TableHead>Actions</TableHead>
							</TableRow>
						</TableHeader>
						<TableBody>
							{query.data.patterns.map(pattern => (
								<TableRow key={pattern.id}>
									<TableCell className="w-full max-w-80 min-w-36 wrap-anywhere whitespace-normal">
										<span className="font-medium">{pattern.title}</span>
										<p className="text-muted-foreground mt-1 font-mono text-xs">{pattern.id}</p>
									</TableCell>
									<TableCell>
										<time dateTime={pattern.firstSeen}>
											{displayDate.format(new Date(pattern.firstSeen))}
										</time>
									</TableCell>
									<TableCell>
										<time dateTime={pattern.lastSeen}>
											{displayDate.format(new Date(pattern.lastSeen))}
										</time>
									</TableCell>
									<TableCell className="text-right font-medium tabular-nums">
										{pattern.matchCount.toLocaleString()}
									</TableCell>
									<TableCell>
										<Badge variant={pattern.isActive ? "default" : "secondary"}>
											{pattern.isActive ? "Active" : "Inactive"}
										</Badge>
									</TableCell>
									<TableCell>
										<Button
											variant="outline"
											size="sm"
											disabled={activation.isPending}
											onClick={() =>
												activation.mutate({ id: pattern.id, isActive: !pattern.isActive })
											}
										>
											{pattern.isActive ? "Deactivate" : "Activate"}
										</Button>
									</TableCell>
								</TableRow>
							))}
						</TableBody>
					</Table>
				</div>
			)}
			{!id && (page > 1 || query.data?.hasNextPage) && (
				<nav aria-label="Scam pattern pages" className="flex flex-wrap items-center gap-3 text-sm">
					<Button variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>
						Previous
					</Button>
					<span>Page {page}</span>
					<Button
						variant="outline"
						disabled={!query.data?.hasNextPage}
						onClick={() => setPage(page + 1)}
					>
						Next
					</Button>
				</nav>
			)}
		</section>
	)
}
