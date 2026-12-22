/**
 * Making a Tag in Homebox: the one call behind the Tag picker's Create and a tapped "+ Tag" offer.
 */
import { tags as tagsApi } from '$lib/api/tags';
import { tagStore } from '$lib/stores/tags.svelte';
import type { TagLike } from '$lib/utils/tagMatch';

/** Create the Tag and put it in the tag store. */
export async function createTag(name: string): Promise<TagLike> {
	const made = await tagsApi.create({ name });
	tagStore.addTag(made);
	return { id: made.id, name: made.name };
}

/** The Tags that exist, and how to make one. */
export const tagDirectory = {
	fetch: (): Promise<readonly TagLike[]> => tagStore.fetchTags(),
	create: createTag,
};
