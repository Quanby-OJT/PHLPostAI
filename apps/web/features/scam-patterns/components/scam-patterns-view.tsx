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
		<section className="min-w-0 space-y-4">
			<h1 className="text-2xl font-semibold">Scam Patterns</h1>
			{id && (
				<Link href="/scam-patterns" className="text-primary underline">
					View all scam patterns
				</Link>
			)}
			{query.isPending && <p role="status">Loading scam patterns…</p>}
			{(query.error || activation.error) && (
				<p role="alert">{(query.error ?? activation.error)?.message}</p>
			)}
			{query.data?.patterns.length === 0 && (
				<p>{id ? "Scam pattern not found." : "No scam patterns on this page."}</p>
			)}
			{query.data && query.data.patterns.length > 0 && (
				<div className="min-w-0 rounded-lg border">
					<Table>
						<TableHeader>
							<TableRow>
								<TableHead>Pattern</TableHead>
								<TableHead>First seen</TableHead>
								<TableHead>Last seen</TableHead>
								<TableHead>Matching submissions</TableHead>
								<TableHead>Status</TableHead>
								<TableHead>Actions</TableHead>
							</TableRow>
						</TableHeader>
						<TableBody>
							{query.data.patterns.map(pattern => (
								<TableRow key={pattern.id}>
									<TableCell>
										<span className="font-medium">{pattern.title}</span>
										<p className="text-muted-foreground text-xs">{pattern.id}</p>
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
									<TableCell>{pattern.matchCount}</TableCell>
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
				<nav aria-label="Scam pattern pages" className="flex items-center gap-2">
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
