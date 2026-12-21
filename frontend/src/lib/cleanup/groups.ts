/**
 * Desk kinds that are lists of groups (spec #45): what a group row says and what dismissing a
 * group stores. A new group kind (Shared asset ID, Messy tags, Messy locations) adds its entries to
 * `titleOf`, `reasonWords` and `dismissalsOf` here, the server kind to `GroupKind` in
 * `lib/api/cleanup.ts` and `groups` on its entry in `kinds.ts`.
 */
import type { Dismissal, ProblemGroup } from '$lib/api/cleanup';

const REASON_WORDS: Record<string, string> = {
	barcode: 'same barcode',
	serial: 'same serial number',
	name: 'similar name',
	unused: 'no item has this Tag',
};

/** "3 items: USB-C Kabel": the size and the first member's name. */
export function groupTitle(group: ProblemGroup): string {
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

/** The Dismissals that dismiss the whole group: every pair of its members (the server sorts a pair). */
export function groupDismissals(group: ProblemGroup): Dismissal[] {
	if (group.kind === 'messy_tag') {
		const tags = group.tags ?? [];
		if (group.reasons.includes('unused')) {
			return tags.map((t): Dismissal => ({ kind: 'unused_tag', subject: [t.tagId] }));
		}
		return tags.flatMap((a, i) =>
			tags.slice(i + 1).map((b): Dismissal => ({ kind: 'messy_tag', subject: [a.tagId, b.tagId] }))
		);
	}
	const ids = group.members.map((m) => m.itemId);
	return ids.flatMap((a, i) =>
		ids.slice(i + 1).map((b): Dismissal => ({ kind: group.kind, subject: [a, b] }))
	);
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
	return groupReasonText(group);
}
