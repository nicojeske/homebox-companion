/**
 * Likely duplicates on Review (spec #46, #178; #177 adds the existing-item side): plain
 * functions over the session record and the batch check's answer. The check (when it runs, what
 * it sends) is `workflows/shelfDuplicates.svelte.ts`; this file decides what the answer means
 * for a card.
 */
import type {
	CardDuplicates,
	DuplicateCandidate,
	DuplicateCardInput,
	DuplicateReason,
} from '$lib/api/items';
import type { ShelfSessionRecord } from '$lib/services/shelfSessionStore';
import { leaveOut } from '$lib/shelf/leftOut';
import { mergeInto } from '$lib/shelf/mergeCards';

/** What the check compares per included card, in list order. */
export function duplicateCards(record: ShelfSessionRecord): DuplicateCardInput[] {
	return record.cards.map((c) => ({
		id: c.id,
		name: c.form.fields.name.value.trim(),
		serial: (c.form.fields.serial?.value ?? '').trim(),
		barcode: (c.form.fields.barcode?.value ?? '').trim(),
	}));
}

/** The answer as one lookup by card id. */
export type DuplicateResults = Readonly<Record<string, CardDuplicates | undefined>>;

/** The warning on a card: it looks like an earlier card that is still on the list. */
export interface CardLookalike {
	/** The earlier card's id and 1-based place in the list. */
	cardId: string;
	position: number;
	name: string | null;
	reasons: DuplicateReason[];
}

/** The earlier card this card still looks like (not answered "Two of them"), or null. */
export function lookalikeOf(
	record: ShelfSessionRecord,
	results: DuplicateResults,
	cardId: string
): CardLookalike | null {
	const card = record.cards.find((c) => c.id === cardId);
	const answer = results[cardId];
	if (!card || !answer) return null;
	const at = record.cards.indexOf(card);
	for (const match of answer.matches) {
		const earlier = record.cards.findIndex((c) => c.id === match.cardId);
		if (earlier < 0 || earlier >= at) continue;
		if (card.differentFrom?.includes(match.cardId)) continue;
		return {
			cardId: match.cardId,
			position: earlier + 1,
			name: record.cards[earlier].form.fields.name.value.trim() || null,
			reasons: match.reasons,
		};
	}
	return null;
}

/** The warning against an existing item (#177): the best candidate and how many more there are. */
export interface CardExisting {
	candidate: DuplicateCandidate;
	/** Every candidate still unanswered, best first. */
	all: DuplicateCandidate[];
	more: number;
}

/** The existing items this card still looks like (not answered "It's a different item"), or null. */
export function existingOf(
	record: ShelfSessionRecord,
	results: DuplicateResults,
	cardId: string
): CardExisting | null {
	const card = record.cards.find((c) => c.id === cardId);
	const all = (results[cardId]?.candidates ?? []).filter(
		(c) => !card?.notDuplicateOf?.includes(c.id)
	);
	if (!card || card.submit?.item || all.length === 0) return null;
	return { candidate: all[0], all, more: all.length - 1 };
}

/** It's a different item: every candidate shown is answered; nothing is stored beyond the session. */
export function dismissExisting(
	record: ShelfSessionRecord,
	cardId: string,
	candidateIds: string[]
): void {
	const card = record.cards.find((c) => c.id === cardId);
	if (!card) return;
	card.notDuplicateOf = [...new Set([...(card.notDuplicateOf ?? []), ...candidateIds])];
}

/** "similar name", "same product barcode" ... as the card's line says it. */
export function reasonLine(reasons: DuplicateReason[]): string {
	const words: Record<DuplicateReason, string> = {
		barcode: 'same product barcode',
		serial: 'same serial',
		name: 'similar name',
	};
	return reasons.map((r) => words[r]).join(' · ');
}

/** The unresolved Likely duplicate cards (against Homebox), for the "need a look" line. */
export function existingCount(record: ShelfSessionRecord, results: DuplicateResults): number {
	return record.cards.filter((c) => existingOf(record, results, c.id)).length;
}

/** Cards with an unresolved warning: they count toward Submit all's "need a look" line. */
export function lookalikeCount(record: ShelfSessionRecord, results: DuplicateResults): number {
	return record.cards.filter((c) => lookalikeOf(record, results, c.id)).length;
}

/**
 * Same thing: the later card is left out as "same as card n", its photos, empty fields and tag
 * number go onto the earlier card (what moved is kept so Put back undoes it).
 */
export function sameThing(record: ShelfSessionRecord, laterId: string, earlierId: string): boolean {
	const merged = mergeInto(record, earlierId, laterId);
	if (!merged) return false;
	return leaveOut(record, laterId, { kind: 'same', cardId: earlierId, merged });
}

/** Two of them: this pair's warning is cleared; the answer is kept on the later card. */
export function keepSeparate(record: ShelfSessionRecord, laterId: string, earlierId: string): void {
	const card = record.cards.find((c) => c.id === laterId);
	if (!card) return;
	card.differentFrom = [...new Set([...(card.differentFrom ?? []), earlierId])];
}
