/**
 * Review's marked card (spec #46, #175): "Next scan goes here". One card is marked; it starts on
 * the first card without a tag number and moves to the next one without a tag after a spare tag
 * lands. Pure helpers over the session record: `marks.card` stores the person's choice (Send
 * scans here, or where the mark moved to); what counts is `markedCardId`.
 */
import type { ShelfCardRecord, ShelfSessionRecord } from '$lib/services/shelfSessionStore';

export const cardNumber = (card: ShelfCardRecord): string => card.form.fields.assetTag.value.trim();

/**
 * The marked card's id, or null on an empty list. The stored mark counts while its card exists
 * and has no tag; one that got a tag (by the form) moves on to the next untagged card, and with
 * none left the stored card stays marked so a rescan can replace its tag.
 */
export function markedCardId(record: ShelfSessionRecord): string | null {
	const { cards } = record;
	const stored = cards.findIndex((c) => c.id === record.marks.card);
	if (stored >= 0 && !cardNumber(cards[stored]!)) return cards[stored]!.id;
	const after = nextUntagged(record, stored);
	if (after) return after;
	return stored >= 0 ? cards[stored]!.id : null;
}

/** The first untagged card after the position `from` (-1: from the start), then from the start. */
export function nextUntagged(record: ShelfSessionRecord, from: number): string | null {
	const { cards } = record;
	for (let step = 1; step <= cards.length; step += 1) {
		const card = cards[(from + step + cards.length) % cards.length];
		if (card && !cardNumber(card)) return card.id;
	}
	return null;
}

/** Send scans here: only on a card without a tag. */
export function markCard(record: ShelfSessionRecord, cardId: string): boolean {
	const card = record.cards.find((c) => c.id === cardId);
	if (!card || cardNumber(card)) return false;
	record.marks.card = cardId;
	return true;
}

/** After a tag landed on `cardId`: the mark goes to the next untagged card (stays when none). */
export function advanceMark(record: ShelfSessionRecord, cardId: string): void {
	const from = record.cards.findIndex((c) => c.id === cardId);
	record.marks.card = nextUntagged(record, from) ?? cardId;
}
