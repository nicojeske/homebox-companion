/**
 * "This is it" on a shelf card (spec #46, #177), as plain data: the checklist over the card's
 * stored form (Quick-add's `planLines` with the card wording), the "will update: ..." text of
 * the Left out entry, and the entries Submit all still has to apply.
 */
import type {
	ShelfCardRecord,
	ShelfLeftOutRecord,
	ShelfSessionRecord,
} from '$lib/services/shelfSessionStore';
import { QuickAddForm } from '$lib/workflows/quickAddForm.svelte';
import { planLines, type ThisIsItLine } from '$lib/workflows/quickAddThisIsIt.svelte';
import type { ItemDetail } from '$lib/types';

/** The checklist of what the card gives `item`: the card's photos, tag, fields and location. */
export function planForCard(
	card: ShelfCardRecord,
	shelf: { id: string; path: string },
	item: ItemDetail
): ThisIsItLine[] {
	const form = new QuickAddForm();
	form.restore(card.form);
	if (!form.location) form.setLocation({ id: shelf.id, path: shelf.path }, null);
	return planLines(form, card.photoIds.length, item, { here: true });
}

/** "moves here, +1 photo, +tag, fills Serial" for the ticked lines ("nothing new" when none). */
export function willText(lines: readonly ThisIsItLine[]): string {
	const ticked = lines.filter((l) => l.checked);
	const part = (line: ThisIsItLine): string => {
		switch (line.key) {
			case 'move':
				return line.label === 'Bring it back'
					? 'brought back'
					: line.label.startsWith('Bring it back')
						? 'brought back, moves here'
						: line.label.startsWith('Mark returned')
							? 'returned, moves here'
							: 'moves here';
			case 'photos': {
				const n = Number(/\d+/.exec(line.label)?.[0] ?? 1);
				return `+${n} ${n === 1 ? 'photo' : 'photos'}`;
			}
			case 'tag':
				return '+tag';
			case 'fields':
				return line.label.replace(/^Fill /, 'fills ');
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
