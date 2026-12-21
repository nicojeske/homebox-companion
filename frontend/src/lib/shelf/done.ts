/** The words of Done (spec #46, #171). */
import type { DoneSummary } from '$lib/workflows/shelfSubmit.svelte';

/** "Added 12 items to Garage › Shelf 2 · 9 tagged" (the tagged part only when some are). */
export function doneHeading(done: Pick<DoneSummary, 'added' | 'location' | 'tagged'>): string {
	const n = done.added.length;
	const where = done.location.path ? ` to ${done.location.path}` : '';
	const tagged = done.tagged > 0 ? ` · ${done.tagged} tagged` : '';
	return `Added ${n} ${n === 1 ? 'item' : 'items'}${where}${tagged}`;
}

/** The location's own name: the last segment of its path ("Garage › Shelf 2" is "Shelf 2"). */
export function locationName(path: string): string {
	const last = path.split('›').pop()?.trim();
	return last || 'the location';
}
