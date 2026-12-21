/**
 * The Tag merge as a `MergeJob` for the merge runner (spec #45, Merge tags): each item's Tags are
 * set through the item state service (merged Tags off, the survivor on once, the rest stay), and
 * only after every item moved are the merged-away Tags deleted, each refused by the server while
 * any item still carries it, and the survivor renamed to the final name. The deletes come first
 * so the name is free when the survivor takes it (a merge into "Cables" from "Cabels" may end up
 * naming the survivor "Cables" too).
 */
import { ApiError } from '$lib/api/client';
import { items } from '$lib/api/items';
import { tags } from '$lib/api/tags';
import type { MergePlan } from '$lib/cleanup/merge/plan';
import { errorMessage } from '$lib/utils/errorMessage';
import type { MergeJob, MergeOutcome } from './mergeRunner.svelte';
import { refreshAfterTagWrite } from './tagWrite';

export function tagMergeJob(plan: MergePlan): MergeJob {
	const mergedIds = plan.merged.map((t) => t.id);
	const into = plan.finalName;
	return {
		title: `Merging into ${into}`,
		name: `Merge into ${into}`,
		rows: plan.items,
		doneText: `Merged into ${into}`,
		finishName: 'Deleting the merged tags',
		async perform(id): Promise<MergeOutcome> {
			try {
				await items.mergeTags(id, plan.survivor.id, mergedIds);
				return { kind: 'done' };
			} catch (error) {
				// 409: it carries none of the merged Tags (moved already, or edited since).
				if (error instanceof ApiError && error.status === 409) {
					return { kind: 'noop', label: 'Already moved' };
				}
				return { kind: 'failed', reason: errorMessage(error, 'Something went wrong') };
			}
		},
		async rescan() {
			const found = new Map<string, { id: string; name: string }>();
			for (const id of mergedIds) {
				for (const entry of (await tags.items(id)).items) found.set(entry.id, entry);
			}
			return [...found.values()];
		},
		async finish() {
			try {
				for (const id of mergedIds) {
					try {
						await tags.remove(id, { onlyIfUnused: true });
					} catch (error) {
						// Deleted by an earlier attempt: nothing left to do for this one.
						if (!(error instanceof ApiError && error.status === 404)) throw error;
					}
				}
				if (plan.survivor.name !== into) await tags.rename(plan.survivor.id, into);
			} finally {
				refreshAfterTagWrite();
			}
		},
	};
}
