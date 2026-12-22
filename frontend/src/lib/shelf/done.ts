/** The words of Done (spec #46, #171). */
import type { DoneSummary } from '$lib/workflows/shelfSubmit.svelte';

/**
 * Done's words: "Added 12 items to Garage › Shelf 2 · 9 tagged" (the tagged part only when some
 * are), and "Updated 2 you already had" when any. With nothing added the update line is the
 * heading ("Added 0 items" never shows).
 */
export function doneWords(
	done: Pick<DoneSummary, 'added' | 'location' | 'tagged'> & { updated?: readonly unknown[] }
): { heading: string; detail: string | null } {
	const n = done.added.length;
	const m = done.updated?.length ?? 0;
	const updated = `Updated ${m} you already had`;
	if (n === 0 && m > 0) return { heading: updated, detail: null };
	const where = done.location.path ? ` to ${done.location.path}` : '';
	const tagged = done.tagged > 0 ? ` · ${done.tagged} tagged` : '';
	return {
		heading: `Added ${n} ${n === 1 ? 'item' : 'items'}${where}${tagged}`,
		detail: m > 0 ? updated : null,
	};
}

/** The location's own name: the last segment of its path ("Garage › Shelf 2" is "Shelf 2"). */
export function locationName(path: string): string {
	const last = path.split('›').pop()?.trim();
	return last || 'the location';
}
