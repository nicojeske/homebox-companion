/**
 * What the screens re-read after a Tag was renamed or deleted from Cleanup (spec #45, Messy tags):
 * the tag list the picker reads, then what an item write re-reads (an open Search, the Cleanup
 * total, the open item view: a deleted Tag left its items). A new Tag write path calls this.
 */
import { tagStore } from '$lib/stores/tags.svelte';
import { refreshAfterItemWrite } from './itemStateChange';

export function refreshAfterTagWrite(): void {
	void tagStore.fetchTags(true);
	refreshAfterItemWrite();
}
