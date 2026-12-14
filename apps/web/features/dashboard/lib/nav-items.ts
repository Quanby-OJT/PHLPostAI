import {
	BubbleChatIcon,
	ChartLineData01Icon,
	CheckmarkBadge01Icon,
	Coins01Icon,
	DashboardSquare01Icon,
	FolderLibraryIcon,
	Globe02Icon,
	InformationCircleIcon,
	Key01Icon,
	Settings02Icon,
	UserMultipleIcon,
} from "@hugeicons/core-free-icons"
import { type IconSvgElement } from "@hugeicons/react"

import { type PermissionName } from "@repo/contracts"

import { canAccess, type AccessProfile, type RoleRequirement } from "./access"

type DashboardHref = `/${string}`

export interface DashboardNavItem {
	label: string
	href: DashboardHref
	icon: IconSvgElement
	section?: string
	requiredPermission?: PermissionName | readonly PermissionName[]
	requiredRole?: RoleRequirement
}

export const navItems: readonly DashboardNavItem[] = [
	{
		label: "Dashboard",
		href: "/dashboard",
		icon: DashboardSquare01Icon,
	},
	{
		// Corpus list + PDF upload (IN-1). Visible with read access; the upload
		// action itself needs corpus.documents.upload + corpus.ingest.run
		// (enforced server-side by the RbacGuard).
		label: "Corpus",
		href: "/corpus",
		icon: FolderLibraryIcon,
		requiredPermission: "corpus.documents.read",
	},
	{
		// KB-1: authoring for knowledge.articles.manage, the review queue for
		// knowledge.articles.approve. Each route is guarded server-side.
		label: "Knowledge base",
		href: "/knowledge",
		icon: FolderLibraryIcon,
		requiredPermission: ["knowledge.articles.manage", "knowledge.articles.approve"],
	},
	{
		// KB-3: unanswered questions grouped into topics to write articles for.
		label: "Knowledge gaps",
		href: "/knowledge-gaps",
		icon: FolderLibraryIcon,
		requiredPermission: "knowledge.gaps.view",
	},
	{
		// KB-2: rate maintenance for knowledge.rates.manage, batch review for
		// knowledge.articles.approve. Each route is guarded server-side.
		label: "Postal rates",
		href: "/rates",
		icon: Coins01Icon,
		requiredPermission: ["knowledge.rates.manage", "knowledge.articles.approve"],
	},
	{
		// TRK-2: wording shown after each official tracking status.
		label: "Status explanations",
		href: "/tracking-explanations",
		icon: InformationCircleIcon,
		requiredPermission: "tracking.explanations.manage",
	},
	{
		// TRK-3: connector health, circuit breaker and active connector settings.
		label: "Tracking connectors",
		href: "/tracking-connectors",
		icon: Settings02Icon,
		requiredPermission: "tracking.connectors.manage",
	},
	{
		// Grounded Q&A over the corpus (CH-1). Only users who can ask see it;
		// the chat route itself is guarded server-side by chat.query.submit.
		label: "Chat",
		href: "/chat",
		icon: BubbleChatIcon,
		requiredPermission: "chat.query.submit",
	},
	{
		label: "Agent inbox",
		href: "/escalations",
		icon: BubbleChatIcon,
		requiredPermission: "escalations.queue.view",
	},
	{
		// ADM-3: transcript search and per-answer provenance (read-only; every open is audited).
		label: "Transcripts",
		href: "/transcripts",
		icon: BubbleChatIcon,
		requiredPermission: "conversations.transcripts.view",
	},
	{
		// ADM-4: search and export the audit trail (every export is itself audited).
		label: "Audit log",
		href: "/audit",
		icon: CheckmarkBadge01Icon,
		section: "Administration",
		requiredPermission: "audit.log.view",
	},
	{
		// ADM-6: export PHLPost's data and configuration in open formats (every export is audited).
		label: "Data exports",
		href: "/exports",
		icon: FolderLibraryIcon,
		section: "Administration",
		requiredPermission: "privacy.exports.create",
	},
	{
		// ADM-7: access and deletion requests for a customer's Session Reference (every action is audited).
		label: "Privacy requests",
		href: "/privacy-requests",
		icon: FolderLibraryIcon,
		section: "Administration",
		requiredPermission: "privacy.requests.manage",
	},
	{
		// ADM-5: how long customer data is kept, a preview of the next run, and legal holds.
		label: "Data retention",
		href: "/retention",
		icon: FolderLibraryIcon,
		section: "Administration",
		requiredPermission: "settings.retention.manage",
	},
	{
		label: "Scam Reports",
		href: "/scam-reports",
		icon: CheckmarkBadge01Icon,
		section: "Administration",
		requiredPermission: "scam.reports.view",
	},
	{
		label: "Scam Patterns",
		href: "/scam-patterns",
		icon: CheckmarkBadge01Icon,
		section: "Administration",
		requiredPermission: "scam.reports.validate",
	},
	{
		label: "Deflection KPI",
		href: "/analytics/deflection",
		icon: ChartLineData01Icon,
		section: "Analytics",
		requiredPermission: "analytics.dashboard.view",
	},
	{
		label: "Scam Trends",
		href: "/analytics/scam-trends",
		icon: ChartLineData01Icon,
		section: "Analytics",
		requiredPermission: "scam.reports.view",
	},
	{
		label: "AI Monitoring",
		href: "/analytics/monitoring",
		icon: ChartLineData01Icon,
		section: "Analytics",
		requiredPermission: "analytics.monitoring.view",
	},
	{
		label: "User Management",
		href: "/user-management",
		icon: UserMultipleIcon,
		section: "Administration",
		requiredPermission: ["users.accounts.manage", "users.roles.manage"],
	},
	{
		// Golden evaluation set console (EV-1). Quality Analysts curate the
		// questions/chunks/answers everything downstream (EV-2..4) reads.
		label: "Evaluation",
		href: "/eval",
		icon: CheckmarkBadge01Icon,
		section: "Administration",
		requiredPermission: ["eval.golden.manage", "eval.runs.execute", "eval.gate.approve"],
	},
	{
		// RP-1 reporting console: audit trail now, RP-2..5 reports plug into
		// the same framework. Export additionally needs reports.reports.export.
		label: "Reports",
		href: "/reports",
		icon: ChartLineData01Icon,
		section: "Administration",
		requiredPermission: "reports.reports.view",
	},
	{
		label: "Assistant Settings",
		href: "/assistant-settings",
		icon: Settings02Icon,
		section: "Administration",
		requiredPermission: "settings.assistant.manage",
	},
	{
		label: "Escalation Rules",
		href: "/escalation-settings",
		icon: Settings02Icon,
		section: "Administration",
		requiredPermission: "settings.escalation.manage",
	},
	{
		// ESC-4: configure external helpdesk delivery and review handoff results.
		label: "Helpdesk Connectors",
		href: "/helpdesk-connectors",
		icon: Settings02Icon,
		section: "Administration",
		requiredPermission: "escalations.connectors.manage",
	},
	{
		// CNV-2: inquiry category classification & self-service eligibility.
		label: "Inquiry Categories",
		href: "/inquiry-categories",
		icon: Settings02Icon,
		section: "Administration",
		requiredPermission: "settings.assistant.manage",
	},
	{
		label: "Risk Indicators",
		href: "/risk-indicators",
		icon: Settings02Icon,
		section: "Administration",
		requiredPermission: "scam.indicators.manage",
	},
	{
		label: "Official Contacts",
		href: "/official-contacts",
		icon: CheckmarkBadge01Icon,
		section: "Administration",
		requiredPermission: "scam.indicators.manage",
	},
	{
		// OB-5: read-only effective-config review (secrets masked server-side).
		label: "Configuration",
		href: "/ops-config",
		icon: Settings02Icon,
		section: "Administration",
		requiredPermission: "ops.config.view",
	},
	{
		label: "Channels",
		href: "/channels",
		icon: Globe02Icon,
		section: "Administration",
		requiredPermission: "channels.channels.manage",
	},
	{
		// Integrator API keys console (SC-3). Keys act with the owner's
		// delegated scopes; every keyed request is audited server-side.
		label: "API Keys",
		href: "/api-keys",
		icon: Key01Icon,
		section: "Administration",
		requiredPermission: "apikeys.keys.manage",
	},
]

export const dashboardRouteTitles: readonly Pick<DashboardNavItem, "href" | "label">[] = [
	...navItems.map(({ href, label }) => ({ href, label })),
	{
		label: "Account",
		href: "/account",
	},
]

export function getDashboardRouteTitle(pathname: string): string {
	const currentRoute = dashboardRouteTitles.find(
		route => pathname === route.href || pathname.startsWith(`${route.href}/`)
	)

	return currentRoute?.label ?? "Dashboard"
}

export function getAccessibleNavItems(access: AccessProfile): DashboardNavItem[] {
	return navItems.filter(item =>
		canAccess(access, {
			requiredPermission: item.requiredPermission,
			requiredRole: item.requiredRole,
		})
	)
}
