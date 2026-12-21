/**
 * Put a product barcode on an existing item, with an Undo (spec #39, Put on an existing item).
 * Same shape as `tagItem`: the write is the server's GET-merge-PUT, the toast's Undo restores
 * the previous value (or removes the Barcode field when there was none). The toast lives in
 * the UI store, so the caller can navigate right after `putBarcode` resolves.
 */
import { itemBarcode } from '$lib/api/itemBarcode';
import { showToast } from '$lib/stores/ui.svelte';
import { errorMessage } from '$lib/utils/errorMessage';
import { UNDO_TOAST_MS } from './tagItem';

/** Write `code` on the item; throws (the server's message) when it is refused. */
export async function putBarcode(
	itemId: string,
	code: string,
	options: { replace?: boolean } = {}
): Promise<void> {
	const write = await itemBarcode.put(itemId, code, options);
	showToast(`${write.code} is on this item`, 'success', UNDO_TOAST_MS, {
		action: {
			label: 'Undo',
			run: async () => {
				try {
					await itemBarcode.restore(itemId, write);
					showToast(`Undone: ${write.code} is off this item`, 'info');
				} catch (err) {
					showToast(`Could not undo: ${errorMessage(err, 'something went wrong')}`, 'error');
				}
			},
		},
	});
}

/** The Barcode an item carries now, read from its detail's custom fields; null for none. */
export function barcodeOf(
	fields: readonly { name: string; textValue: string | null }[]
): string | null {
	const entry = fields.find((f) => f.name === 'Barcode');
	return entry?.textValue?.trim() || null;
}
