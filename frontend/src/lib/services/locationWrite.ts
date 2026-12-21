/**
 * What the screens re-read after a location write (create, rename, move, delete; spec #43): the
 * location tree that feeds every picker, and an open Search (its paths and places). The twin of
 * `refreshAfterItemWrite` for locations; every location write path calls this.
 */
import { cleanupCounts } from '$lib/cleanup/counts.svelte';
import { searchState } from '$lib/search/searchState.svelte';
import { locationNavigator } from './locationNavigator.svelte';

export async function refreshAfterLocationWrite(): Promise<void> {
	await locationNavigator.loadTree().catch(() => undefined);
	void cleanupCounts.refresh();
	searchState.revalidate();
}
