/**
 * The location merge as a `MergeJob` for the merge runner (spec #45, Merge locations): each item
 * (lent and gone ones too) is put in the survivor through the item state service's keep-state
 * `Relocate`. Only after every item moved does `finish` run, through the location service:
 * sub-locations of the merged-away ones are re-parented under the survivor, the survivor takes
 * the final name, and then each merged-away location is deleted (the service refuses while
 * anything is still in it). The survivor keeps its own parent and catch-all flag, untouched.
 * `finish` reads the sub-locations fresh and is safe to repeat (Retry failed).
 */
import { ApiError } from '$lib/api/client';
import { items } from '$lib/api/items';
import { locations } from '$lib/api/locations';
import type { MergePlan } from '$lib/cleanup/merge/plan';
import { errorMessage } from '$lib/utils/errorMessage';
import { refreshAfterItemWrite } from './itemStateChange';
import { refreshAfterLocationWrite } from './locationWrite';
import type { MergeJob, MergeOutcome } from './mergeRunner.svelte';

export function locationMergeJob(plan: MergePlan): MergeJob {
	const survivorId = plan.survivor.id;
	const mergedIds = plan.merged.map((l) => l.id);
	const into = plan.finalName;
	return {
		title: `Merging into ${into}`,
		name: `Merge into ${into}`,
		rows: plan.items,
		doneText: `Merged into ${into}`,
		finishName: 'Re-parenting and deleting the merged locations',
		async perform(id): Promise<MergeOutcome> {
			try {
				await items.relocate(id, survivorId);
				return { kind: 'done' };
			} catch (error) {
				// 409: it is in the survivor already (moved by an earlier attempt).
				if (error instanceof ApiError && error.status === 409) {
					return { kind: 'noop', label: 'Already moved' };
				}
				return { kind: 'failed', reason: errorMessage(error, 'Something went wrong') };
			}
		},
		async finish() {
			try {
				const { locations: all } = await locations.overview();
				for (const child of all.filter((l) => l.parentId && mergedIds.includes(l.parentId))) {
					await locations.update(child.id, { parent_id: survivorId });
				}
				if (plan.survivor.name !== into) await locations.update(survivorId, { name: into });
				for (const id of mergedIds) {
					try {
						await locations.remove(id);
					} catch (error) {
						// Deleted by an earlier attempt: nothing left to do for this one.
						if (!(error instanceof ApiError && error.status === 404)) throw error;
					}
				}
			} finally {
				await refreshAfterLocationWrite();
				refreshAfterItemWrite();
			}
		},
	};
}
