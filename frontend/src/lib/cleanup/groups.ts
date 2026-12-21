/**
 * Desk kinds that are lists of groups (spec #45): what a group row says and what dismissing a
 * group stores. A new group kind (Shared asset ID, Messy tags) adds its entries to `titleOf`,
 * `reasonWords` and `groupDismissals` here, the server kind to `GroupKind` in
 * `lib/api/cleanup.ts` and `groups` on its entry in `kinds.ts`. Likely duplicates list items
 * (`members`); Messy locations list locations (`places`).
 */
import type { Dismissal, ProblemGroup } from '$lib/api/cleanup';

const REASON_WORDS: Record<string, string> = {
	barcode: 'same barcode',
	serial: 'same serial number',
	name: 'similar name',
	empty: 'empty',
	unused: 'no item has this Tag',
};

/** An empty location is a group of one (Messy locations). */
export function isEmptyLocation(group: ProblemGroup): boolean {
	return group.kind === 'location' && group.reasons.includes('empty');
}

/** "3 items: USB-C Kabel": the size and the first member's name; "2 locations: Garage"; an empty one by name. */
export function groupTitle(group: ProblemGroup): string {
	if (group.kind === 'shared_asset_id') return `${group.id} on ${group.members.length} things`;
	if (group.kind === 'location') {
		return isEmptyLocation(group)
			? (group.places[0]?.name ?? '')
			: `${group.places.length} locations: ${group.places[0]?.name ?? ''}`;
	}
	if (group.kind === 'messy_tag') {
		const tags = group.tags ?? [];
		return group.reasons.includes('unused')
			? `Unused tag: ${tags[0]?.name ?? ''}`
			: `${tags.length} tags: ${tags[0]?.name ?? ''}`;
	}
	return `${group.members.length} items: ${group.members[0]?.name ?? ''}`;
}

/** Why the members are linked: "Same barcode, similar name". */
export function groupReasonText(group: ProblemGroup): string {
	const text = group.reasons.map((r) => REASON_WORDS[r] ?? r).join(', ');
	return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Every pair of `ids` as Dismissals of `kind` (the server sorts a pair). */
export function pairDismissals(ids: string[], kind: Dismissal['kind'] = 'duplicate'): Dismissal[] {
	return ids.flatMap((a, i) => ids.slice(i + 1).map((b): Dismissal => ({ kind, subject: [a, b] })));
}

/**
 * The Dismissals that dismiss the whole group: every pair of its members (the server sorts a pair);
 * an empty location dismisses itself.
 */
export function groupDismissals(group: ProblemGroup): Dismissal[] {
	if (group.kind === 'shared_asset_id') return [{ kind: group.kind, subject: [group.id] }];
	if (isEmptyLocation(group)) return [{ kind: 'empty_location', subject: [group.id] }];
	if (group.kind === 'messy_tag') {
		const tags = group.tags ?? [];
		if (group.reasons.includes('unused')) {
			return tags.map((t): Dismissal => ({ kind: 'unused_tag', subject: [t.tagId] }));
		}
		return tags.flatMap((a, i) =>
			tags.slice(i + 1).map((b): Dismissal => ({ kind: 'messy_tag', subject: [a.tagId, b.tagId] }))
		);
	}
	const kind = group.kind === 'location' ? 'messy_location' : group.kind;
	const ids =
		group.kind === 'location' ? group.places.map((p) => p.id) : group.members.map((m) => m.itemId);
	return pairDismissals(ids, kind);
}

/** "No items", "1 item", "3 items". */
export function itemCountText(count: number): string {
	return count === 0 ? 'No items' : `${count} ${count === 1 ? 'item' : 'items'}`;
}

/** The line under a group's title: why the members link; a Tag set lists its Tags with their counts. */
export function groupSubline(group: ProblemGroup): string {
	if (group.kind === 'messy_tag' && !group.reasons.includes('unused')) {
		return (group.tags ?? []).map((t) => `${t.name}: ${itemCountText(t.itemCount)}`).join(', ');
	}
	if (group.kind === 'location') {
		const reason = groupReasonText(group);
		if (isEmptyLocation(group)) {
			// Two "Box 3" are told apart by where they are.
			const parent = (group.places[0]?.path ?? []).slice(0, -1).join(' › ');
			return parent ? `${reason} · in ${parent}` : reason;
		}
		return `${reason}: ${group.places.map((p) => p.name).join(', ')}`;
	}
	return groupReasonText(group);
}
