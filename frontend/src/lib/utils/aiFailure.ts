/**
 * Why a look at the photos (detect, correct) failed, in plain words; null when the error says
 * nothing that helps ("AI unavailable" is the host's to say). Every place that shows a failed AI
 * read uses these words: Quick-add, the shelf card's form and the shelf scan's tiles.
 */
const CONNECTION = 'No connection';
const TIMEOUT = 'The AI took too long';
const NOT_SET_UP = 'The AI is not set up';
const UNREADABLE = "The AI's answer couldn't be read";

/** The server's error codes (`src/homebox_companion/core/exceptions.py`). */
const BY_CODE: Record<string, string> = {
	LLM_TIMEOUT: TIMEOUT,
	LLM_NOT_CONFIGURED: NOT_SET_UP,
	CAPABILITY_UNSUPPORTED: NOT_SET_UP,
	JSON_REPAIR_FAILED: UNREADABLE,
};

export function aiFailureReason(error: unknown): string | null {
	if (!(error instanceof Error)) return null;
	// By name, not instanceof, as in `errorMessage`: this module does not import the API client.
	if (error.name === 'NetworkError' && 'isTimeout' in error)
		return error.isTimeout ? TIMEOUT : CONNECTION;
	if (error.name !== 'ApiError') return null;
	const { status, data } = error as Error & { status?: number; data?: unknown };
	const code = data && typeof data === 'object' && 'code' in data ? String(data.code) : '';
	return BY_CODE[code] ?? (status === 504 ? TIMEOUT : null);
}
