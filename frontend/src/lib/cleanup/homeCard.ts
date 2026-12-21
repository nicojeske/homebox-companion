/** What Home's Cleanup card shows (spec #45, ticket #164): the unscoped total, the three biggest kinds, a Walk chip. */
import type { CleanupOverview } from '$lib/api/cleanup';
import { CLEANUP_KINDS, WALK_KINDS, countKey } from './kinds';
import { walkRooms } from './rooms';

export interface CleanupCard {
	count: number;
	/** The three biggest kinds with open problems, biggest first. */
	kinds: { label: string; count: number }[];
	/** "Not tagged 12 · Vague names 7 · No photo 5". */
	breakdown: string;
	/** The Room with the most walk problems (touch only); `null` on a mouse or when none has any. */
	walk: { id: string; name: string; count: number } | null;
}

/** The card, or `null` (no card) before the first answer and while nothing is open. */
export function cleanupCard(
	overview: CleanupOverview | null,
	opts: { touch: boolean }
): CleanupCard | null {
	if (!overview || overview.total <= 0) return null;
	const kinds = CLEANUP_KINDS.map((kind, order) => ({
		label: kind.label,
		count: overview.counts[countKey(kind) ?? ''] ?? 0,
		order,
	}))
		.filter((k) => k.count > 0)
		.sort((a, b) => b.count - a.count || a.order - b.order)
		.slice(0, 3)
		.map(({ label, count }) => ({ label, count }));
	let walk: CleanupCard['walk'] = null;
	if (opts.touch) {
		const keys = WALK_KINDS.flatMap((k) => countKey(k) ?? []);
		const rooms = walkRooms(overview.rooms, keys);
		for (const room of rooms) if (!walk || room.count > walk.count) walk = room;
	}
	return {
		count: overview.total,
		kinds,
		breakdown: kinds.map((k) => `${k.label} ${k.count}`).join(' · '),
		walk,
	};
}
