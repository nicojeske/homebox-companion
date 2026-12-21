/**
 * "Show n dismissed" (spec #45): the dismissed list as rows. Pair dismissals (Likely duplicates,
 * Messy locations, Messy tags) are one row per connected component of pairs of one kind: Not this
 * one on a group of five leaves up to ten pairs, which read as "5 items: USB-C Kabel" and Restore
 * as one. Every other dismissal is a row of its own.
 */
import type { Dismissal } from '$lib/api/cleanup';

export interface DismissedRow {
	/** Every Dismissal the row stands for (Restore removes them all). */
	dismissals: Dismissal[];
	name: string;
}

/** The pair kinds, with the words for what a component holds and what is gone. */
const PAIRS: Record<string, { plural: string; gone: string }> = {
	duplicate: { plural: 'items', gone: 'An item that is gone' },
	messy_location: { plural: 'locations', gone: 'A location that is gone' },
	messy_tag: { plural: 'tags', gone: 'A Tag that is gone' },
};

const GONE: Record<string, string> = { unused_tag: 'A Tag that is gone' };

/** Connected components of the pairs of `list`, each a list of the pairs, in first-seen order. */
function components(list: Dismissal[]): Dismissal[][] {
	const parent = new Map<string, string>();
	const find = (id: string): string => {
		let root = id;
		while (parent.get(root) !== root) root = parent.get(root) as string;
		parent.set(id, root);
		return root;
	};
	for (const { subject } of list) {
		for (const id of subject) if (!parent.has(id)) parent.set(id, id);
		for (const id of subject.slice(1)) parent.set(find(id), find(subject[0]));
	}
	const byRoot = new Map<string, Dismissal[]>();
	for (const d of list) {
		const root = find(d.subject[0]);
		byRoot.set(root, [...(byRoot.get(root) ?? []), d]);
	}
	return [...byRoot.values()];
}

export function groupDismissed(list: Dismissal[], names: Record<string, string>): DismissedRow[] {
	const rows: { at: number; row: DismissedRow }[] = [];
	const paired = new Map<string, Dismissal[]>();
	list.forEach((d, at) => {
		if (PAIRS[d.kind]) paired.set(d.kind, [...(paired.get(d.kind) ?? []), d]);
		else {
			const name =
				d.kind === 'shared_asset_id'
					? d.subject[0]
					: (names[d.subject[0]] ?? GONE[d.kind] ?? 'An item that is gone');
			rows.push({ at, row: { dismissals: [d], name } });
		}
	});
	for (const [kind, pairs] of paired) {
		const words = PAIRS[kind];
		for (const group of components(pairs)) {
			const ids = [...new Set(group.flatMap((d) => d.subject))];
			const first = names[ids[0]] ?? words.gone;
			rows.push({
				at: list.indexOf(group[0]),
				row: { dismissals: group, name: `${ids.length} ${words.plural}: ${first}` },
			});
		}
	}
	return rows.sort((a, b) => a.at - b.at).map((r) => r.row);
}
