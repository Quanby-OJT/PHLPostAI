import { describe, expect, it } from "vitest"

import { canAccess, type AccessProfile } from "./access"
import { getAccessibleNavItems, getDashboardRouteTitle, navItems } from "./nav-items"

const noAccess: AccessProfile = {
	roles: [],
	permissions: [],
}

describe("canAccess", () => {
	it("allows base items without requirements", () => {
		expect(canAccess(noAccess, {})).toBe(true)
	})

	it("allows the System Administrator role to satisfy permission requirements", () => {
		expect(
			canAccess(
				{ roles: ["System Administrator"], permissions: [] },
				{ requiredPermission: "users.roles.manage" }
			)
		).toBe(true)
	})

	it("allows exact permission matches", () => {
		expect(
			canAccess(
				{ roles: [], permissions: ["chat.query.submit"] },
				{ requiredPermission: "chat.query.submit" }
			)
		).toBe(true)
	})

	it("allows top-level dotted wildcard grants", () => {
		expect(
			canAccess(
				{ roles: [], permissions: ["corpus.*"] },
				{ requiredPermission: "corpus.documents.upload" }
			)
		).toBe(true)
	})

	it("allows mid-level dotted wildcard grants", () => {
		expect(
			canAccess(
				{ roles: [], permissions: ["corpus.documents.*"] },
				{ requiredPermission: "corpus.documents.upload" }
			)
		).toBe(true)
	})

	it("denies wildcard grants outside the required prefix", () => {
		expect(
			canAccess(
				{ roles: [], permissions: ["corpus.*"] },
				{ requiredPermission: "chat.query.submit" }
			)
		).toBe(false)
		expect(
			canAccess(
				{ roles: [], permissions: ["corpus.documents.*"] },
				{ requiredPermission: "corpus.ingest.run" }
			)
		).toBe(false)
	})

	it("allows any listed permission to match", () => {
		expect(
			canAccess(
				{ roles: [], permissions: ["users.roles.manage"] },
				{ requiredPermission: ["users.accounts.manage", "users.roles.manage"] }
			)
		).toBe(true)
	})

	it("allows role requirements to match", () => {
		expect(
			canAccess(
				{ roles: ["Knowledge Manager"], permissions: [] },
				{ requiredRole: "Knowledge Manager" }
			)
		).toBe(true)
	})

	it("denies restricted items when no requirement matches", () => {
		expect(canAccess(noAccess, { requiredPermission: "audit.log.view" })).toBe(false)
		expect(
			canAccess({ roles: ["End User"], permissions: [] }, { requiredRole: "Knowledge Manager" })
		).toBe(false)
	})
})

describe("navItems", () => {
	it("defines base and RBAC-gated dashboard destinations", () => {
		expect(navItems).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ label: "Dashboard", href: "/dashboard" }),
				expect.objectContaining({
					label: "Corpus",
					href: "/corpus",
					requiredPermission: "corpus.documents.read",
				}),
				expect.objectContaining({
					label: "Chat",
					href: "/chat",
					requiredPermission: "chat.query.submit",
				}),
				expect.objectContaining({
					label: "User Management",
					href: "/user-management",
					section: "Administration",
					requiredPermission: ["users.accounts.manage", "users.roles.manage"],
				}),
			])
		)
	})

	it("filters visible items from the shared access helper", () => {
		expect(getAccessibleNavItems(noAccess).map(item => item.label)).toEqual(["Dashboard"])

		expect(
			getAccessibleNavItems({ roles: [], permissions: ["users.roles.manage"] }).map(
				item => item.label
			)
		).toContain("User Management")

		expect(
			getAccessibleNavItems({ roles: [], permissions: ["users.*"] }).map(item => item.label)
		).toContain("User Management")

		expect(
			getAccessibleNavItems({ roles: [], permissions: ["channels.channels.manage"] }).map(
				item => item.label
			)
		).toContain("Channels")

		expect(
			getAccessibleNavItems({ roles: [], permissions: ["corpus.documents.read"] }).map(
				item => item.label
			)
		).toContain("Corpus")

		expect(
			getAccessibleNavItems({ roles: [], permissions: ["corpus.*"] }).map(item => item.label)
		).toContain("Corpus")

		expect(
			getAccessibleNavItems({ roles: [], permissions: ["chat.query.submit"] }).map(
				item => item.label
			)
		).toContain("Chat")

		expect(
			getAccessibleNavItems({ roles: [], permissions: ["chat.*"] }).map(item => item.label)
		).toContain("Chat")

		expect(getAccessibleNavItems(noAccess).map(item => item.label)).not.toContain("Chat")

		// KB-1: managers and approvers both reach the knowledge base.
		for (const key of ["knowledge.articles.manage", "knowledge.articles.approve"]) {
			expect(
				getAccessibleNavItems({ roles: [], permissions: [key] }).map(item => item.label)
			).toContain("Knowledge base")
		}
		expect(getAccessibleNavItems(noAccess).map(item => item.label)).not.toContain("Knowledge base")

		// KB-3: knowledge gaps need knowledge.gaps.view.
		expect(
			getAccessibleNavItems({
				roles: [],
				permissions: ["knowledge.gaps.view"],
			}).map(item => item.label)
		).toContain("Knowledge gaps")
		expect(getAccessibleNavItems(noAccess).map(item => item.label)).not.toContain("Knowledge gaps")

		// TRK-2: status explanations need tracking.explanations.manage.
		expect(
			getAccessibleNavItems({
				roles: [],
				permissions: ["tracking.explanations.manage"],
			}).map(item => item.label)
		).toContain("Status explanations")
		expect(getAccessibleNavItems(noAccess).map(item => item.label)).not.toContain(
			"Status explanations"
		)

		// TRK-3: the connectors screen needs tracking.connectors.manage.
		expect(
			getAccessibleNavItems({
				roles: [],
				permissions: ["tracking.connectors.manage"],
			}).map(item => item.label)
		).toContain("Tracking connectors")
		expect(getAccessibleNavItems(noAccess).map(item => item.label)).not.toContain(
			"Tracking connectors"
		)

		// ADM-3: transcripts need conversations.transcripts.view.
		expect(
			getAccessibleNavItems({
				roles: [],
				permissions: ["conversations.transcripts.view"],
			}).map(item => item.label)
		).toContain("Transcripts")
		expect(getAccessibleNavItems(noAccess).map(item => item.label)).not.toContain("Transcripts")

		expect(
			getAccessibleNavItems({ roles: ["System Administrator"], permissions: [] }).map(
				item => item.label
			)
		).toEqual([
			"Dashboard",
			"Corpus",
			"Knowledge base",
			"Knowledge gaps",
			"Postal rates",
			"Status explanations",
			"Tracking connectors",
			"Chat",
			"Agent inbox",
			"Transcripts",
			"Audit log",
			"Data exports",
			"Privacy requests",
			"Data retention",
			"Scam Reports",
			"Scam Patterns",
			"Deflection KPI",
			"Scam Trends",
			"AI Monitoring",
			"User Management",
			"Evaluation",
			"Reports",
			"Assistant Settings",
			"Escalation Rules",
			"Helpdesk Connectors",
			"Inquiry Categories",
			"Risk Indicators",
			"Official Contacts",
			"Configuration",
			"Channels",
			"API Keys",
		])
	})

	it("shows Scam Reports for the read grant independently of the validation grant", () => {
		const labels = (permissions: string[]) =>
			getAccessibleNavItems({ roles: [], permissions }).map(item => item.label)
		expect(labels(["scam.reports.view"])).toContain("Scam Reports")
		expect(labels(["scam.reports.validate"])).not.toContain("Scam Reports")
		expect(labels([])).not.toContain("Scam Reports")
		expect(labels(["scam.reports.validate"])).toContain("Scam Patterns")
		expect(labels(["scam.reports.view"])).not.toContain("Scam Patterns")
	})

	it("keeps Scam Trends and AI Monitoring behind their own grants", () => {
		const analyticsLinks = (permission: string) =>
			getAccessibleNavItems({ roles: [], permissions: [permission] })
				.map(item => item.href)
				.filter(href => href.startsWith("/analytics/"))
		expect(analyticsLinks("scam.reports.view")).toEqual(["/analytics/scam-trends"])
		expect(analyticsLinks("analytics.monitoring.view")).toEqual(["/analytics/monitoring"])
	})

	it("gates both SCM-2 destinations with the same permission", () => {
		const scmPages = ["/risk-indicators", "/official-contacts"]
		const visible = getAccessibleNavItems({
			roles: [],
			permissions: ["scam.indicators.manage"],
		}).map(item => item.href)
		expect(visible).toEqual(expect.arrayContaining(scmPages))
		expect(getAccessibleNavItems(noAccess).some(item => scmPages.includes(item.href))).toBe(false)
	})

	it("resolves mobile header titles from dashboard routes", () => {
		expect(getDashboardRouteTitle("/dashboard")).toBe("Dashboard")
		expect(getDashboardRouteTitle("/corpus")).toBe("Corpus")
		expect(getDashboardRouteTitle("/chat")).toBe("Chat")
		expect(getDashboardRouteTitle("/escalations")).toBe("Agent inbox")
		expect(getDashboardRouteTitle("/scam-reports")).toBe("Scam Reports")
		expect(getDashboardRouteTitle("/user-management")).toBe("User Management")
		expect(getDashboardRouteTitle("/account")).toBe("Account")
	})
})
