/**
 * When the search index refreshes on its own (spec #41, Index > Triggers): the app opening, and
 * the tab coming back after 10 minutes or more away. Every write the companion makes updates the
 * index on the server already; pull-to-refresh and the refresh icon are Search's.
 */

/** Away at least this long, the tab refreshes the index when it comes back. */
export const STALE_AFTER_MS = 10 * 60 * 1000;

/** The slice of `document` the watcher needs; injectable for tests. */
export interface VisibilitySource {
	readonly visibilityState: DocumentVisibilityState;
	addEventListener(type: 'visibilitychange', listener: () => void): void;
	removeEventListener(type: 'visibilitychange', listener: () => void): void;
}

/** Refresh now (the app opened) and whenever the tab comes back after `STALE_AFTER_MS`. Returns a stop function. */
export function watchFreshness(
	refresh: () => void,
	doc: VisibilitySource,
	now: () => number = Date.now
): () => void {
	let hiddenAt: number | null = null;
	const onChange = () => {
		if (doc.visibilityState === 'hidden') {
			hiddenAt = now();
		} else if (hiddenAt !== null) {
			const away = now() - hiddenAt;
			hiddenAt = null;
			if (away >= STALE_AFTER_MS) refresh();
		}
	};
	refresh();
	doc.addEventListener('visibilitychange', onChange);
	return () => doc.removeEventListener('visibilitychange', onChange);
}

/** "Updated just now", "Updated 3 min ago", "Updated 2 h ago", "Updated 4 days ago"; null without a time. */
export function updatedAgo(
	iso: string | null | undefined,
	now: number = Date.now()
): string | null {
	if (!iso) return null;
	const then = Date.parse(iso);
	if (Number.isNaN(then)) return null;
	const minutes = Math.floor(Math.max(0, now - then) / 60_000);
	if (minutes < 1) return 'Updated just now';
	if (minutes < 60) return `Updated ${minutes} min ago`;
	const hours = Math.floor(minutes / 60);
	if (hours < 24) return `Updated ${hours} h ago`;
	const days = Math.floor(hours / 24);
	return `Updated ${days} ${days === 1 ? 'day' : 'days'} ago`;
}
