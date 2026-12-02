"use client"

import { Settings02Icon } from "@hugeicons/core-free-icons"

import { PageHeader } from "@/core/components/page-header"
import { Badge } from "@/core/components/ui/badge"
import { Card, CardContent, CardHeader, CardTitle } from "@/core/components/ui/card"
import {
	useConnectorsQuery,
	type ConnectorHealthUi,
} from "@/features/tracking-connectors/api/connectors.hooks"
import { ConnectorSettingsForm } from "@/features/tracking-connectors/components/connector-settings-form"

const BREAKER_LABELS: Record<ConnectorHealthUi["breaker"], string> = {
	closed: "Closed",
	open: "Open",
	half_open: "Half open (trial next)",
}

function formatMs(value: number | null): string {
	return value === null ? "—" : `${Math.round(value)} ms`
}

/** Tracking connectors (TRK-3): health from integration_log and the active settings. */
export function ConnectorsView() {
	const query = useConnectorsQuery()
	const data = query.data

	return (
		<section className="flex w-full max-w-5xl flex-col gap-6 p-4 md:p-6">
			<PageHeader
				icon={Settings02Icon}
				title="Tracking connectors"
				description="Health of each tracking source. When a source keeps failing, lookups stop calling it and customers get an honest 'unavailable' answer until a trial lookup succeeds."
			/>
			{query.isPending ? <p className="text-muted-foreground text-sm">Loading...</p> : null}
			{query.isError ? (
				<p className="text-destructive text-sm" role="alert">
					{query.error.message}
				</p>
			) : null}
			{data ? (
				<>
					<ul aria-label="Tracking connectors" className="grid gap-3">
						{data.connectors.map(connector => (
							<li key={connector.code}>
								<ConnectorCard connector={connector} windowHours={data.windowHours} />
							</li>
						))}
					</ul>
					<Card>
						<CardHeader>
							<CardTitle>Settings</CardTitle>
						</CardHeader>
						<CardContent>
							<ConnectorSettingsForm
								key={JSON.stringify(data.settings)}
								settings={data.settings}
								connectorCodes={data.connectors.map(connector => connector.code)}
							/>
						</CardContent>
					</Card>
				</>
			) : null}
		</section>
	)
}

function ConnectorCard({
	connector,
	windowHours,
}: {
	connector: ConnectorHealthUi
	windowHours: number
}) {
	return (
		<Card>
			<CardContent className="flex flex-col gap-3">
				<div className="flex flex-wrap items-center gap-2">
					<span className="font-mono text-sm font-medium">{connector.code}</span>
					{connector.active ? <Badge>Active</Badge> : null}
					<Badge variant={connector.breaker === "closed" ? "outline" : "destructive"}>
						Breaker: {BREAKER_LABELS[connector.breaker]}
					</Badge>
				</div>
				<dl className="grid grid-cols-2 gap-2 text-sm md:grid-cols-4">
					<div>
						<dt className="text-muted-foreground">Success rate ({windowHours} h)</dt>
						<dd>
							{connector.successRate === null
								? "No calls yet"
								: `${Math.round(connector.successRate * 100)}% of ${connector.calls}`}
						</dd>
					</div>
					<div>
						<dt className="text-muted-foreground">Median latency</dt>
						<dd>{formatMs(connector.medianLatencyMs)}</dd>
					</div>
					<div>
						<dt className="text-muted-foreground">95th percentile</dt>
						<dd>{formatMs(connector.p95LatencyMs)}</dd>
					</div>
					<div>
						<dt className="text-muted-foreground">Consecutive failures</dt>
						<dd>{connector.consecutiveFailures}</dd>
					</div>
				</dl>
				{connector.openedAt ? (
					<p className="text-sm">Opened {new Date(connector.openedAt).toLocaleString()}</p>
				) : null}
				<p className="text-muted-foreground text-sm">
					Last error:{" "}
					{connector.lastError
						? `${connector.lastError.message} (${new Date(connector.lastError.at).toLocaleString()})`
						: "None"}
				</p>
			</CardContent>
		</Card>
	)
}
