/**
 * Making a Tag in Homebox: the one call behind the Tag picker's Create and a tapped "+ Tag" offer.
 */
import { tags as tagsApi } from '$lib/api/tags';
import { tagStore } from '$lib/stores/tags.svelte';
import type { TagLike } from '$lib/utils/tagMatch';
import { refreshAfterTagCreate } from './tagWrite';

/** The Tags that exist, and how to make one (what `QuickAddForm.acceptTagOffer` works with). */
export interface TagDirectory {
	fetch(): Promise<readonly TagLike[]>;
	create(name: string): Promise<TagLike>;
}

/** Create the Tag, put it in the tag store and re-read what counts Tags. */
export async function createTag(name: string): Promise<TagLike> {
	const made = await tagsApi.create({ name });
	tagStore.addTag(made);
	refreshAfterTagCreate();
	return { id: made.id, name: made.name };
}

/** The tag store's Tags and `createTag`. */
export const tagDirectory: TagDirectory = {
	fetch: (): Promise<readonly TagLike[]> => tagStore.fetchTags(),
	create: createTag,
};
