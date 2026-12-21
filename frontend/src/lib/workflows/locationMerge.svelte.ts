/**
 * The location merge flow (spec #45, Merge locations): `MergeFlow` with the location kind.
 * Cleanup's Messy locations open it from a set (`locationMergeFlow.start(ids)`), from one location
 * or empty (Merge any...); `MergeFlowSheet` is mounted once in the layout. A location and anything
 * inside it can't both be picked: the other is greyed out.
 */
import { locations, type LocationOverviewEntry } from '$lib/api/locations';
import { locationSummary } from '$lib/cleanup/merge/plan';
import { locationMergeJob } from '$lib/services/locationMerge';
import { MergeFlow, type MergeKind } from './mergeFlow.svelte';

/** The overview read by the last `loadCandidates`: parents for the pick rule, children for the summary. */
let known: Record<string, LocationOverviewEntry> = {};

function isInside(id: string, ancestorId: string): boolean {
	for (let at = known[id]?.parentId; at; at = known[at]?.parentId) {
		if (at === ancestorId) return true;
	}
	return false;
}

export const locationMergeKind: MergeKind = {
	noun: 'location',
	title: 'Merge locations',
	loadCandidates: async () => {
		const { locations: all } = await locations.overview();
		known = Object.fromEntries(all.map((l) => [l.id, l]));
		return all
			.map((l) => {
				const above = l.path.slice(0, -1).map((p) => p.name);
				return { id: l.id, name: l.name, detail: above.length ? above.join(' › ') : undefined };
			})
			.sort((a, b) => a.name.localeCompare(b.name));
	},
	// Items whose parent is the location itself, gone ones too. Items inside a container item travel
	// with the container (the page lists them as here too, so they are filtered out).
	loadItems: async (id) =>
		(await locations.page(id, { showGone: true })).items
			.filter((i) => i.parentId === id)
			.map((i) => ({ id: i.id, name: i.name })),
	refuse: (candidate, picked) => {
		for (const other of picked) {
			if (isInside(candidate.id, other.id)) return `Inside ${other.name}`;
			if (isInside(other.id, candidate.id)) return `Contains ${other.name}`;
		}
		return null;
	},
	summary: (plan) => {
		const merged = plan.merged.map((l) => l.id);
		const subs = Object.values(known).filter(
			(l) => l.parentId && merged.includes(l.parentId)
		).length;
		return locationSummary(plan, subs);
	},
	job: locationMergeJob,
};

export const locationMergeFlow = new MergeFlow(locationMergeKind);
