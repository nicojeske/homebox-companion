/**
 * The Tag merge flow (spec #45, Merge tags): `MergeFlow` with the Tag kind. Cleanup's Messy tags
 * open it from a set (`tagMergeFlow.start(ids)`), from one Tag (Merge with another tag...) or empty
 * (Merge any...); `MergeFlowSheet` is mounted once in the layout.
 */
import { tags } from '$lib/api/tags';
import { tagSummary } from '$lib/cleanup/merge/plan';
import { tagMergeJob } from '$lib/services/tagMerge';
import { MergeFlow, type MergeKind } from './mergeFlow.svelte';

export const tagMergeKind: MergeKind = {
	noun: 'tag',
	title: 'Merge tags',
	loadCandidates: async () =>
		(await tags.list())
			.map((t) => ({ id: t.id, name: t.name }))
			.sort((a, b) => a.name.localeCompare(b.name)),
	loadItems: async (id) => (await tags.items(id)).items,
	summary: tagSummary,
	job: tagMergeJob,
};

export const tagMergeFlow = new MergeFlow(tagMergeKind);
