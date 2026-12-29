/**
 * Splitting a card (spec #46, #174): Tell the AI "these are two cables" answers with several
 * items, and the card is replaced in place by that many cards, each with the same photos.
 *
 * Each new card is its own item's answer through Quick-add's rules (AI chips, "+ Tag" offers),
 * on the original's location and its non-AI Tags (the default Tag stays). The original's tag
 * number, Product barcode and Move tag here stay with the first card: a number names one thing.
 */
import { answerFields, filledCustomFields, offerAiTags } from '$lib/workflows/quickAddAi.svelte';
import { QuickAddForm } from '$lib/workflows/quickAddForm.svelte';
import type { ShelfCardRecord, ShelfSessionRecord } from '$lib/services/shelfSessionStore';
import type { DetectedWithTags } from './cards.svelte';

/** The cards an answer of several items makes out of `original`, in the answer's order. */
export async function splitCards(
	original: ShelfCardRecord,
	items: readonly DetectedWithTags[]
): Promise<ShelfCardRecord[]> {
	const aiTags = new Set(original.form.aiTagIds ?? []);
	const cards: ShelfCardRecord[] = [];
	for (const [index, item] of items.entries()) {
		const form = new QuickAddForm();
		if (original.form.location) form.setLocation(original.form.location, null);
		form.setTags(original.form.tags.filter((t) => !aiTags.has(t.id)));
		for (const [name, value] of answerFields(item)) form.fill(name, value, 'ai');
		await offerAiTags(form, item);
		if (index === 0) keepIdentity(form, original);
		const customFields = filledCustomFields(item);
		cards.push({
			id: crypto.randomUUID(),
			// Deliberately split: never "Looks like card n" against its own siblings.
			...(index > 0 ? { differentFrom: cards.map((c) => c.id) } : {}),
			tileId: original.tileId,
			form: form.snapshot(),
			photoIds: [...original.photoIds],
			...(original.crop ? { crop: { ...original.crop } } : {}),
			...(Object.keys(customFields).length > 0 ? { customFields } : {}),
		});
	}
	return cards;
}

/** What names one thing and so stays with the first card: tag number, barcode (and its lookup). */
function keepIdentity(form: QuickAddForm, original: ShelfCardRecord): void {
	const { fields } = original.form;
	if (fields.assetTag.value) form.set('assetTag', fields.assetTag.value, fields.assetTag.source);
	if (original.form.moveFrom) form.setMoveFrom(original.form.moveFrom);
	if (fields.barcode.value) form.set('barcode', fields.barcode.value, fields.barcode.source);
	if (original.form.lookup) form.setLookup(original.form.lookup);
}

/**
 * Replace a card by `cards` where it stands in the list. The mark (Next scan goes here) moves
 * to the first of them. False when the card is not on the list.
 */
export function replaceCard(
	record: ShelfSessionRecord,
	cardId: string,
	cards: readonly ShelfCardRecord[]
): boolean {
	const at = record.cards.findIndex((c) => c.id === cardId);
	if (at < 0 || cards.length === 0) return false;
	record.cards.splice(at, 1, ...cards);
	if (record.marks.card === cardId) record.marks.card = cards[0].id;
	if (record.marks.tagged === cardId) record.marks.tagged = cards[0].id;
	return true;
}
