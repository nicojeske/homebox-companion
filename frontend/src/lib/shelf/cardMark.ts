/**
 * Review's marked card (spec #46, #175, widened by #206): the card the next scan goes to. It
 * starts on the first card without a tag number and moves to the next one without a tag after a
 * spare tag lands; with every card tagged it is the first card. Any card can be chosen, tagged or
 * not (`markCard`), but never one Submit all has added. Pure helpers over the session record:
 * `marks.card` is where the mark is, `marks.chosen` the tagged card chosen by hand; what counts
 * is `markedCardId`.
 */
import type { ShelfCardRecord, ShelfSessionRecord } from '$lib/services/shelfSessionStore';

export const cardNumber = (card: ShelfCardRecord): string => card.form.fields.assetTag.value.trim();

/** A card a scan can still change: it has no item yet. */
const open = (card: ShelfCardRecord): boolean => !card.submit?.item;

/**
 * The marked card's id, or null when no card can take a scan. The stored mark counts while its
 * card has no tag or was chosen with one; a card tagged since it was marked (by the form, Print n)
 * moves on to the next untagged card.
 */
export function markedCardId(record: ShelfSessionRecord): string | null {
	const { cards, marks } = record;
	const at = cards.findIndex((c) => c.id === marks.card);
	const stored = cards[at];
	if (stored && open(stored) && (!cardNumber(stored) || marks.chosen === stored.id))
		return stored.id;
	return nextUntagged(record, at) ?? cards.find(open)?.id ?? null;
}

/** The first untagged card after the position `from` (-1: from the start), then from the start. */
export function nextUntagged(record: ShelfSessionRecord, from: number): string | null {
	const { cards } = record;
	for (let step = 1; step <= cards.length; step += 1) {
		const card = cards[(from + step + cards.length) % cards.length];
		if (card && open(card) && !cardNumber(card)) return card.id;
	}
	return null;
}

/** Send scans here. */
export function markCard(record: ShelfSessionRecord, cardId: string): boolean {
	const card = record.cards.find((c) => c.id === cardId);
	if (!card || !open(card)) return false;
	record.marks.card = cardId;
	record.marks.chosen = cardNumber(card) ? cardId : null;
	return true;
}

/** After a tag landed on `cardId`: the mark goes to the next untagged card. */
export function advanceMark(record: ShelfSessionRecord, cardId: string): void {
	const from = record.cards.findIndex((c) => c.id === cardId);
	record.marks.card = nextUntagged(record, from);
}
