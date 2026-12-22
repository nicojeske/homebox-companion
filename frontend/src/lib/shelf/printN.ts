/**
 * Print n on Review (spec #46, #179), as plain data: which cards take a new number and how a
 * number goes onto a card. The bulk Print tags runner does the printing (a second instance whose
 * write only sets the number on the card); Homebox learns the number at Submit all.
 */
import type { ShelfCardRecord, ShelfSessionRecord } from '$lib/services/shelfSessionStore';
import type { PrintTarget } from '$lib/workflows/bulkPrintTags.svelte';

/** The cards Print n numbers: included, no item yet, no number, in list order. */
export function untaggedCards(record: ShelfSessionRecord): ShelfCardRecord[] {
	return record.cards.filter(
		(card) => !card.submit?.item && card.form.fields.assetTag.value.trim() === ''
	);
}

/** The runner's targets for those cards. Cards have no Homebox photo: the sheet is not used. */
export function printTargets(record: ShelfSessionRecord): PrintTarget[] {
	return untaggedCards(record).map((card) => ({
		id: card.id,
		name: card.form.fields.name.value.trim() || 'No name yet',
		photoId: null,
		assetId: null,
	}));
}

/** Gives a card its printed number; false when it is gone (left out), numbered or an item already. */
export function setCardNumber(
	record: ShelfSessionRecord,
	cardId: string,
	assetId: string
): boolean {
	const card = record.cards.find((c) => c.id === cardId);
	if (!card || card.submit?.item || card.form.fields.assetTag.value.trim()) return false;
	card.form.fields.assetTag = { value: assetId, source: 'printed', pills: [] };
	return true;
}
