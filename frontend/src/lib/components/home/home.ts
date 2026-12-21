/**
 * Home's logic (spec #37, Home): which shortcut dividers show, and Recently added's size and guide
 * words. Kept out of the markup so it is testable.
 */
import {
	resolveDestination,
	type NavContext,
	type NavEntry,
	type NavId,
} from '$lib/navigation/config';

/** The shortcut dividers on Home, in order. Destinations come from the nav config. */
const SHORTCUT_IDS: readonly NavId[] = ['move', 'scanShelf', 'printTags'];

/**
 * The shortcut dividers for this device. Move things and Scan a shelf are touch only; Print tags
 * shows wherever the browser can print. When none is left Home hides the whole row.
 */
export function homeShortcuts(ctx: NavContext): NavEntry[] {
	return SHORTCUT_IDS.map((id) => resolveDestination(id, ctx)).filter(
		(e): e is NavEntry => e !== null
	);
}

/** How many items Home's Recently added drawer shows. */
export const RECENT_COUNT = 8;

/** Guide words for the drawer: its first and last entry, e.g. "Cable box — Wrench". */
export function guideWords(items: readonly { name: string }[]): string | undefined {
	if (items.length === 0) return undefined;
	const first = items[0].name;
	const last = items[items.length - 1].name;
	return items.length === 1 ? first : `${first} — ${last}`;
}
