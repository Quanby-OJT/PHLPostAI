export interface TrackingEvent {
	statusCode: string
	description: string
	location: string
	occurredAt: string
}

/** TRK-3: names the secret a connector reads at call time; the secret itself never passes through here. */
export interface TrackingLookupContext {
	credentialsRef: string | null
}

/** A tracking connector. Returns null when the source has no record of the number. */
export interface TrackingSource {
	readonly code: string
	lookup(
		trackingNumber: string,
		signal: AbortSignal,
		context?: TrackingLookupContext
	): Promise<TrackingEvent | null>
}

export const TRACKING_SOURCES = Symbol("TRACKING_SOURCES")
