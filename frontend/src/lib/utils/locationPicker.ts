/**
 * The location picker's list (spec #40, Move): the location tree as indented rows, or, once the
 * user types, the matching locations with their full path. Pure; the sheet draws it.
 */

import type { FlatLocation } from '$lib/stores/locations.svelte';

const SEPARATOR = ' › ';

export interface PickerRow {
	id: string;
	name: string;
	/** The container's path ("Garage › Workbench"), empty for a top-level location. */
	parentPath: string;
	/** Nesting level of the tree (0 = top level). */
	depth: number;
	/** The item is in this location already. */
	here: boolean;
}

function toRow(entry: FlatLocation, currentId: string | null | undefined): PickerRow {
	const names = entry.path.split(SEPARATOR);
	return {
		id: entry.location.id,
		name: entry.location.name,
		parentPath: names.slice(0, -1).join(SEPARATOR),
		depth: names.length - 1,
		here: entry.location.id === currentId,
	};
}

/**
 * The rows to show. No query: the whole tree, depth-first. A query: every location whose path
 * holds every typed word (case-insensitive), names that start with the first word before the
 * rest, in tree order within each group. `excludeId` leaves out that location and everything
 * inside it.
 * `alsoExclude` leaves out more ids (no subtree walk: the caller lists them all).
 */
export function pickerRows(
	flat: readonly FlatLocation[],
	query: string,
	currentId?: string | null,
	excludeId?: string | null,
	/** More ids to leave out, each already counted with everything inside it. */
	alsoExclude?: ReadonlySet<string>
): PickerRow[] {
	if (alsoExclude?.size) flat = flat.filter((entry) => !alsoExclude.has(entry.location.id));
	const excluded = excludeId ? flat.find((entry) => entry.location.id === excludeId) : undefined;
	if (excluded) {
		// By the tree's ids, not the path text: same-named siblings and names holding " › " are safe.
		const gone = new Set<string>();
		const collect = (loc: FlatLocation['location']): void => {
			gone.add(loc.id);
			loc.children?.forEach(collect);
		};
		collect(excluded.location);
		flat = flat.filter((entry) => !gone.has(entry.location.id));
	}
	const words = query.toLowerCase().split(/\s+/).filter(Boolean);
	if (words.length === 0) return flat.map((entry) => toRow(entry, currentId));
	const matches = flat.filter((entry) => {
		const path = entry.path.toLowerCase();
		return words.every((word) => path.includes(word));
	});
	const starts = (entry: FlatLocation) => entry.location.name.toLowerCase().startsWith(words[0]);
	return [...matches.filter(starts), ...matches.filter((entry) => !starts(entry))].map((entry) =>
		toRow(entry, currentId)
	);
}

/**
 * The picker's Recent group: the picked places in their own order, out of the rows this picker
 * offers, so a deleted or excluded one drops out, and so does "here" unless it can be picked.
 */
export function recentRows(
	picked: readonly string[],
	rows: readonly PickerRow[],
	{ herePickable }: { herePickable: boolean }
): PickerRow[] {
	const byId = new Map(rows.filter((row) => herePickable || !row.here).map((row) => [row.id, row]));
	return picked.flatMap((id) => byId.get(id) ?? []);
}
