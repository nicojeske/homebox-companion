/**
 * Left out (spec #46, ticket #172): plain functions over the session record. A left-out card
 * leaves `record.cards` (so Submit all, Print n and the duplicate checks see only included
 * cards) and waits in `record.leftOut` with its reason and its place; Put back reverses it.
 *
 * A card leaves out with a reason: `{kind:'removed'}`, `{kind:'have', ...}` ("already have it ·
 * will update: ...") or `{kind:'same', cardId}` ("same as card 3"); `reasonText` words each one.
 */
import { photoIssueText } from '$lib/shelf/submit';
import { undoMerge } from '$lib/shelf/mergeCards';
import { isAdded } from '$lib/shelf/numbers';
import type {
	ShelfCardRecord,
	ShelfLeftOutReason,
	ShelfLeftOutRecord,
	ShelfSessionRecord,
} from '$lib/services/shelfSessionStore';

/**
 * Leaves a card out; false when it is not on the list, or has its item already (a card left out
 * then would lose the item and the photos it still owes).
 */
export function leaveOut(
	record: ShelfSessionRecord,
	cardId: string,
	reason: ShelfLeftOutReason = { kind: 'removed' }
): boolean {
	const at = record.cards.findIndex((c) => c.id === cardId);
	if (at < 0 || record.cards[at].submit?.item) return false;
	const [card] = record.cards.splice(at, 1);
	const slot = record.cards.slice(0, at).filter((c) => c.tileId === card.tileId).length;
	// A card left out keeps no number: it is a spare asset tag again (spec). An "already have it"
	// entry is the exception: its tag is written onto the existing item at Submit all.
	if (reason.kind !== 'have') {
		if (card.form.fields.assetTag)
			card.form.fields.assetTag = { value: '', source: null, pills: [] };
		card.form.moveFrom = null;
	}
	record.leftOut.push({ id: card.id, card, slot, reason });
	if (record.marks.card === cardId) record.marks.card = null;
	return true;
}

/** Where a card goes back: tile order, then its slot among its tile's cards. */
function insertAt(record: ShelfSessionRecord, card: ShelfCardRecord, slot: number): number {
	const order = (id: string) => record.tiles.findIndex((t) => t.id === id);
	const own = order(card.tileId);
	const same = record.cards
		.map((c, i) => [c, i] as const)
		.filter(([c]) => c.tileId === card.tileId);
	if (same.length > 0) return slot < same.length ? same[slot][1] : same[same.length - 1][1] + 1;
	const after = record.cards.findIndex((c) => order(c.tileId) > own);
	return after < 0 ? record.cards.length : after;
}

/**
 * Put back: the card returns to its place on the list; false when there is no such entry. What a
 * Same thing gave the other card stays there once that one is an item.
 */
export function putBack(record: ShelfSessionRecord, cardId: string): boolean {
	const entry = record.leftOut.find((e) => e.id === cardId);
	if (!entry) return false;
	record.leftOut = record.leftOut.filter((e) => e !== entry);
	const { reason } = entry;
	if (reason.kind === 'same' && reason.merged && !isAdded(record, reason.cardId))
		undoMerge(record, reason.cardId, reason.merged);
	record.cards.splice(insertAt(record, entry.card, entry.slot), 0, entry.card);
	return true;
}

/** The reason as the Left out list says it. */
export function reasonText(reason: ShelfLeftOutReason, record: ShelfSessionRecord): string {
	switch (reason.kind) {
		case 'removed':
			return 'removed';
		case 'have':
			return `already have it · will update: ${reason.will}`;
		case 'same': {
			const at = record.cards.findIndex((c) => c.id === reason.cardId);
			return at < 0 ? 'same as another card' : `same as card ${at + 1}`;
		}
	}
}

export interface LeftOutRow {
	id: string;
	name: string | null;
	photoId: string | null;
	reason: string;
	/** Submit all's answer on an "already have it" entry (#177). */
	updated: boolean;
	error: string | null;
	/** "1 of 3 photos didn't upload" */
	photoIssue: string | null;
}

export function leftOutRows(record: ShelfSessionRecord): LeftOutRow[] {
	return record.leftOut.map((e: ShelfLeftOutRecord) => ({
		id: e.id,
		name: e.card.form.fields.name.value.trim() || null,
		photoId: e.card.photoIds[0] ?? null,
		reason: reasonText(e.reason, record),
		updated: !!e.card.submit?.item,
		error: e.card.submit?.item ? null : (e.card.submit?.error ?? null),
		photoIssue: photoIssueText(e.card),
	}));
}

/** Cards and left-out entries read from a tile: what removing the tile takes with it. */
export function cardsOfTile(record: ShelfSessionRecord, tileId: string): number {
	return (
		record.cards.filter((c) => c.tileId === tileId).length +
		record.leftOut.filter((e) => e.card.tileId === tileId).length
	);
}
