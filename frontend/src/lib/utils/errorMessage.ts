/**
 * A user-facing message from anything thrown: an Error's (or ApiError's) message, a thrown
 * string, or an object's `message`; `fallback` when there is none. A failed fetch reads as a
 * plain reason, not the endpoint and the browser's words ("Failed to fetch").
 */
export function errorMessage(error: unknown, fallback: string): string {
	// By name, not instanceof: this module must not import the API client.
	if (error instanceof Error && error.name === 'NetworkError' && 'isTimeout' in error) {
		return error.isTimeout ? 'The server took too long' : 'No connection';
	}
	if (error instanceof Error) return error.message || fallback;
	if (typeof error === 'string') return error || fallback;
	if (error && typeof error === 'object' && 'message' in error) {
		const message = (error as { message: unknown }).message;
		if (typeof message === 'string' && message) return message;
	}
	return fallback;
}

/** The request never got an answer (no connection, or a timeout). */
export function isOffline(error: unknown): boolean {
	// By name, as above.
	return error instanceof Error && error.name === 'NetworkError';
}
