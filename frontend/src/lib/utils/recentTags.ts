/**
 * The Tags last saved on an item or picked on this device (spec #40, Tag picker: "Recent"), newest
 * first, at most 8, kept in localStorage. Every path that saves an item's Tags records them here
 * (`recordRecentTags`). The picker shows each under its current name, so only the id has to be right.
 */
import { browserStorage } from './browserStorage';
import type { TagLike } from './tagMatch';

export const RECENT_TAGS_KEY = 'hbc.recentTags';
export const RECENT_TAGS_MAX = 8;

/** `picked` moved to the front of `recent` (once), cut to the newest 8. */
export function withPicked(recent: readonly TagLike[], picked: readonly TagLike[]): TagLike[] {
	const merged = [...picked].reverse().map(({ id, name }) => ({ id, name }));
	for (const tag of recent) merged.push(tag);
	const seen = new Set<string>();
	return merged
		.filter((tag) => (seen.has(tag.id) ? false : (seen.add(tag.id), true)))
		.slice(0, RECENT_TAGS_MAX);
}

export function loadRecentTags(storage: Storage | null = browserStorage()): TagLike[] {
	try {
		const parsed: unknown = JSON.parse(storage?.getItem(RECENT_TAGS_KEY) ?? '[]');
		if (!Array.isArray(parsed)) return [];
		return parsed
			.filter(
				(entry): entry is TagLike =>
					typeof entry?.id === 'string' && typeof entry?.name === 'string'
			)
			.slice(0, RECENT_TAGS_MAX);
	} catch {
		return [];
	}
}

/** Record Tags just saved or picked (in pick order: the last one is the newest). */
export function recordRecentTags(
	picked: readonly TagLike[],
	storage: Storage | null = browserStorage()
): TagLike[] {
	const next = withPicked(loadRecentTags(storage), picked);
	try {
		storage?.setItem(RECENT_TAGS_KEY, JSON.stringify(next));
	} catch {
		// Storage full or blocked: Recent is a convenience.
	}
	return next;
}
