/**
 * What the app re-reads after a chat action was approved and ran (spec #41, Counts: "they refresh
 * after every state change", chat approvals included). The server's index already took the write;
 * this brings the screens in step: the Lent out / Gone counts (nav, the More tab's dot, Home's
 * card), an open Search, and the tag and location lists.
 */
import { cleanupCounts } from '$lib/cleanup/counts.svelte';
import { searchCounts } from '$lib/search/counts.svelte';
import { searchState } from '$lib/search/searchState.svelte';
import { locationNavigator } from '$lib/services/locationNavigator.svelte';
import { tagStore } from '$lib/stores/tags.svelte';
import { chatLogger as log } from '$lib/utils/logger';

/** Tools that change an item's state (lent, returned, gone) or remove an item: the counts move. */
const STATE_TOOLS = new Set(['lend_item', 'return_item', 'mark_gone', 'undo_gone', 'delete_item']);
/** Tools that change what Search shows for an item without touching the counts. */
const ITEM_TOOLS = new Set(['create_item', 'update_item', 'upload_attachment']);
const TAG_TOOLS = new Set(['create_tag', 'update_tag', 'delete_tag']);
const LOCATION_TOOLS = new Set(['create_location', 'update_location', 'delete_location']);

/** The reloads, injectable for tests. */
export interface ChatToolCaches {
	tags(): Promise<unknown>;
	locations(): Promise<unknown>;
	counts(): Promise<unknown>;
	/** Rerun the search on screen (does nothing while Search is closed). */
	search(): void;
	/** The Cleanup total: any write to an item, tag or location can change it. */
	cleanup?(): Promise<unknown>;
}

const appCaches: ChatToolCaches = {
	tags: () => tagStore.fetchTags(true),
	locations: () => locationNavigator.loadTree(),
	counts: () => searchCounts.refresh(),
	search: () => searchState.revalidate(),
	cleanup: () => cleanupCounts.refresh(),
};

/** Re-read whatever `toolName` changed. A failed reload is logged, never thrown. */
export async function refreshAfterChatTool(
	toolName: string,
	caches: ChatToolCaches = appCaches
): Promise<void> {
	const reloads: Promise<unknown>[] = [];
	if (TAG_TOOLS.has(toolName)) reloads.push(caches.tags());
	if (LOCATION_TOOLS.has(toolName)) reloads.push(caches.locations());
	if (STATE_TOOLS.has(toolName)) reloads.push(caches.counts());
	const searchShows =
		STATE_TOOLS.has(toolName) ||
		ITEM_TOOLS.has(toolName) ||
		TAG_TOOLS.has(toolName) ||
		LOCATION_TOOLS.has(toolName);
	if (searchShows) {
		caches.search();
		if (caches.cleanup) reloads.push(caches.cleanup());
	}
	const results = await Promise.allSettled(reloads);
	for (const result of results) {
		if (result.status === 'rejected') {
			log.warn(`Failed to refresh caches after ${toolName}:`, result.reason);
		}
	}
}
