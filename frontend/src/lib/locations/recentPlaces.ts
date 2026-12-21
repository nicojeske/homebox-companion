/**
 * The location pages last opened on this device (spec #43, Recent places on Home), newest first,
 * at most 6, kept in localStorage as ids. Names and counts are read fresh from the overview, so an
 * id that no longer exists (deleted, or from another group) simply drops out.
 */
import type { LocationOverviewEntry } from '$lib/api/locations';
import { browserStorage } from '$lib/utils/browserStorage';

export const RECENT_PLACES_KEY = 'hbc.recentPlaces';
export const RECENT_PLACES_MAX = 6;

export interface RecentPlace {
	id: string;
	/** The path's last segment. */
	name: string;
	/** The segment above it; null for a Room. */
	parent: string | null;
	/** Items in it and below it. */
	itemCount: number;
}

export function loadRecentPlaces(storage: Storage | null = browserStorage()): string[] {
	try {
		const parsed: unknown = JSON.parse(storage?.getItem(RECENT_PLACES_KEY) ?? '[]');
		if (!Array.isArray(parsed)) return [];
		return parsed.filter((id): id is string => typeof id === 'string').slice(0, RECENT_PLACES_MAX);
	} catch {
		return [];
	}
}

/** Record that a location page was opened: it goes to the front, once. */
export function recordRecentPlace(
	id: string,
	storage: Storage | null = browserStorage()
): string[] {
	const next = [id, ...loadRecentPlaces(storage).filter((x) => x !== id)].slice(
		0,
		RECENT_PLACES_MAX
	);
	try {
		storage?.setItem(RECENT_PLACES_KEY, JSON.stringify(next));
	} catch {
		// Storage full or blocked: Recent places is a convenience.
	}
	return next;
}

/** The stored ids as cards, in visit order, leaving out ids the overview does not have. */
export function recentPlaceEntries(
	ids: readonly string[],
	overview: readonly LocationOverviewEntry[]
): RecentPlace[] {
	const byId = new Map(overview.map((e) => [e.id, e]));
	const places: RecentPlace[] = [];
	for (const id of ids) {
		const e = byId.get(id);
		if (!e) continue;
		places.push({
			id,
			name: e.path[e.path.length - 1]?.name ?? e.name,
			parent: e.path.length > 1 ? e.path[e.path.length - 2].name : null,
			itemCount: e.itemCount,
		});
	}
	return places;
}
