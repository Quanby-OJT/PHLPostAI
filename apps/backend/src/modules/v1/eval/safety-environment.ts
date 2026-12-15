export type SafetyEnvironment = {
	nodeEnv: string
	databaseUrl: string
	ragServiceUrl?: string
	trackingConnector: string
}

function isLoopback(url: URL) {
	return ["127.0.0.1", "localhost"].includes(url.hostname)
}

export function supportsSharedEvaluationEnvironment(configuration: SafetyEnvironment) {
	try {
		const database = new URL(configuration.databaseUrl)
		const rag = configuration.ragServiceUrl ? new URL(configuration.ragServiceUrl) : null
		return (
			configuration.nodeEnv !== "production" &&
			["postgres:", "postgresql:"].includes(database.protocol) &&
			/^[a-z0-9-]+\.pooler\.supabase\.com$/i.test(database.hostname) &&
			database.port === "6543" &&
			database.pathname === "/postgres" &&
			database.searchParams.get("sslmode") === "verify-full" &&
			rag !== null &&
			rag.protocol === "http:" &&
			isLoopback(rag) &&
			configuration.trackingConnector === "mock"
		)
	} catch {
		return false
	}
}
