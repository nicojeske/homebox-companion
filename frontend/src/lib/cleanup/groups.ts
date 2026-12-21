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
};

/** "3 items: USB-C Kabel": the size and the first member's name. */
export function groupTitle(group: ProblemGroup): string {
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

/** The Dismissals that dismiss the whole group: every pair of its members. */
export function groupDismissals(group: ProblemGroup): Dismissal[] {
	return pairDismissals(
		group.members.map((m) => m.itemId),
		group.kind
	);
}
