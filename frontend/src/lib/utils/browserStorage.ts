/**
 * This browser's localStorage, or null where there is none (server-side, or blocked in private
 * mode). Services keep per-browser state there and take it as an injectable for tests.
 */
export function browserStorage(): Storage | null {
	try {
		return typeof localStorage === 'undefined' ? null : localStorage;
	} catch {
		return null;
	}
}
