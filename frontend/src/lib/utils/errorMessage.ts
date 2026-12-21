/**
 * A user-facing message from anything thrown: an Error's (or ApiError's) message, a thrown
 * string, or an object's `message`; `fallback` when there is none.
 */
export function errorMessage(error: unknown, fallback: string): string {
	if (error instanceof Error) return error.message || fallback;
	if (typeof error === 'string') return error || fallback;
	if (error && typeof error === 'object' && 'message' in error) {
		const message = (error as { message: unknown }).message;
		if (typeof message === 'string' && message) return message;
	}
	return fallback;
}
