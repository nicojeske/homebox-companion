/**
 * Put a product barcode on an existing item, with an Undo (spec #39, Put on an existing item).
 * Same shape as `tagItem`: the write is the server's GET-merge-PUT, the toast's Undo restores
 * the previous value (or removes the Barcode field when there was none). The toast lives in
 * the UI store, so the caller can navigate right after `putBarcode` resolves.
 */
import { itemBarcode } from '$lib/api/itemBarcode';
import { undoableToast } from './undoableToast';

/** The name of the custom field an item's product barcode is kept in (the server writes it too). */
export const BARCODE_FIELD = 'Barcode';

/** Write `code` on the item; throws (the server's message) when it is refused. */
export async function putBarcode(
	itemId: string,
	code: string,
	options: { replace?: boolean } = {}
): Promise<void> {
	const write = await itemBarcode.put(itemId, code, options);
	undoableToast(`${write.code} is on this item`, {
		run: () => itemBarcode.restore(itemId, write),
		undone: `Undone: ${write.code} is off this item`,
	});
}

/** The Barcode an item carries now, read from its detail's custom fields; null for none. */
export function barcodeOf(
	fields: readonly { name: string; textValue: string | null }[]
): string | null {
	const entry = fields.find((f) => f.name === BARCODE_FIELD);
	return entry?.textValue?.trim() || null;
}
