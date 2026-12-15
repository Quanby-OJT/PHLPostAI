export function safetyRetryDelayMs(headers: Headers): number | null {
	const delays = [...headers.entries()]
		.filter(([name]) => /^retry-after(?:-|$)/i.test(name))
		.map(([, value]) => Number(value))
		.filter(value => Number.isFinite(value) && value >= 0)

	if (!delays.length) return null
	return Math.min(90_000, Math.max(250, Math.ceil(Math.max(...delays) * 1000) + 50))
}
