/**
 * "Update this item" on a shelf card (spec #46, #177), as plain data: the checklist over the card's
 * stored form (Quick-add's `planLines` with the card wording), the "will update: ..." text of
 * the Left out entry, and the entries Submit all still has to apply.
 */
import type {
	ShelfCardRecord,
	ShelfPlace,
	ShelfLeftOutRecord,
	ShelfSessionRecord,
} from '$lib/services/shelfSessionStore';
import { QuickAddForm } from '$lib/workflows/quickAddForm.svelte';
import {
	planLines,
	type MoveKind,
	type ThisIsItLine,
} from '$lib/workflows/quickAddThisIsIt.svelte';
import type { ItemDetail } from '$lib/types';

/** The checklist of what the card gives `item`: the card's photos, tag, fields and location. */
export function planForCard(
	card: ShelfCardRecord,
	shelf: ShelfPlace,
	item: ItemDetail
): ThisIsItLine[] {
	const form = new QuickAddForm();
	form.restore(card.form);
	if (!form.location) form.setLocation({ id: shelf.id, path: shelf.path }, null);
	return planLines(form, card.photoIds.length, item, { here: true });
}

const MOVE_WORDS: Record<MoveKind, string> = {
	bringBack: 'brought back',
	bringBackAndMove: 'brought back, moves here',
	returnAndMove: 'returned, moves here',
	move: 'moves here',
};

/** "moves here, +1 photo, +tag, fills Serial" for the ticked lines ("nothing new" when none). */
export function willText(lines: readonly ThisIsItLine[]): string {
	const ticked = lines.filter((l) => l.checked);
	const part = (line: ThisIsItLine): string => {
		switch (line.key) {
			case 'move':
				return MOVE_WORDS[line.move ?? 'move'];
			case 'photos': {
				const n = line.count ?? 1;
				return `+${n} ${n === 1 ? 'photo' : 'photos'}`;
			}
			case 'tag':
				return '+tag';
			case 'fields':
				return `fills ${(line.filled ?? []).join(', ')}`;
		}
	};
	const order = ['move', 'photos', 'tag', 'fields'];
	const words = order.flatMap((key) => ticked.filter((l) => l.key === key).map(part));
	return words.length > 0 ? words.join(', ') : 'nothing new';
}

export type HaveEntry = ShelfLeftOutRecord & {
	reason: Extract<ShelfLeftOutRecord['reason'], { kind: 'have' }>;
};

/** The left-out "already have it" entries: Submit all updates their items. */
export function haveEntries(record: ShelfSessionRecord): HaveEntry[] {
	return record.leftOut.filter((e): e is HaveEntry => e.reason.kind === 'have');
}
