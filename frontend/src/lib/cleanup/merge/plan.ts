/**
 * The N-way merge's plan (spec #45, Merge tags / Merge locations): what a pick, a survivor and a
 * final name come to, as pure data the flow shows and the runner runs. Tags and locations share
 * it: a candidate is anything with an id and a name, the items are what has to move off a
 * merged-away candidate, and only the summary's words differ.
 */
export interface MergeCandidate {
	id: string;
	name: string;
	/** A second line that tells equal names apart (a location's path). */
	detail?: string;
}

/** One item that has to move (a Tag's carrier, a location's content). */
export interface MergeItem {
	id: string;
	name: string;
}

export interface MergePlan {
	survivor: MergeCandidate;
	/** The picked ones that go, in pick order. */
	merged: MergeCandidate[];
	/** The survivor's name once the merge is done. */
	finalName: string;
	/** Every item of the merged ones, once, in the order they were picked and listed. */
	items: MergeItem[];
}

/** Pre-picked survivor: the candidate with the most items (the first one on a tie). */
export function defaultSurvivor(
	picked: readonly MergeCandidate[],
	items: Readonly<Record<string, readonly MergeItem[]>>
): string {
	let best = picked[0];
	for (const c of picked) {
		if ((items[c.id]?.length ?? 0) > (items[best.id]?.length ?? 0)) best = c;
	}
	return best.id;
}

export function buildPlan(
	picked: readonly MergeCandidate[],
	survivorId: string,
	finalName: string,
	items: Readonly<Record<string, readonly MergeItem[]>>
): MergePlan {
	const survivor = picked.find((c) => c.id === survivorId) ?? picked[0];
	const merged = picked.filter((c) => c.id !== survivor.id);
	const seen = new Set<string>();
	const moving: MergeItem[] = [];
	for (const c of merged) {
		for (const it of items[c.id] ?? []) {
			if (seen.has(it.id)) continue;
			seen.add(it.id);
			moving.push(it);
		}
	}
	return {
		survivor,
		merged,
		finalName: finalName.split(/\s+/).filter(Boolean).join(' ') || survivor.name,
		items: moving,
	};
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** The Tag merge's summary: "41 items retagged, 2 tags deleted after every item moved. ..." */
export function tagSummary(plan: MergePlan): string {
	const deleted = plural(plan.merged.length, 'tag', 'tags');
	const tail = "This can't be undone.";
	if (plan.items.length === 0) return `No items to retag, ${deleted} deleted. ${tail}`;
	return `${plural(plan.items.length, 'item', 'items')} retagged, ${deleted} deleted after every item moved. ${tail}`;
}

/**
 * The location merge's summary: "23 items moved (lent and gone ones too), 4 sub-locations
 * re-parented, 2 locations deleted after everything moved." `subLocations` = how many direct
 * sub-locations the merged-away locations have.
 */
export function locationSummary(plan: MergePlan, subLocations: number): string {
	const parts = [
		`${plural(plan.items.length, 'item', 'items')} moved (lent and gone ones too)`,
		`${plural(subLocations, 'sub-location', 'sub-locations')} re-parented`,
		`${plural(plan.merged.length, 'location', 'locations')} deleted after everything moved`,
	];
	return `${parts.join(', ')}. This can't be undone.`;
}
