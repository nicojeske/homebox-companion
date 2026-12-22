/**
 * Put an asset tag number on an existing item, with an Undo (spec #39, Tag an existing item).
 * The write is the server's GET-merge-PUT; the toast's Undo restores the previous Asset ID.
 * "Put on an existing item" for barcodes follows the same shape: write, then a toast whose
 * action reverses it. The toast outlives the page that wrote it (it lives in the UI store), so
 * the caller can navigate right after `tagItem` resolves. The screens re-read after the write and
 * after its Undo.
 */
import { items } from '$lib/api/items';
import { refreshAfterItemWrite } from './itemStateChange';
import { undoableToast } from './undoableToast';

/**
 * Write `assetId` on the item; throws (the server's message) when it is refused. `undone` runs
 * once an Undo went through.
 */
export async function tagItem(
	itemId: string,
	assetId: string,
	{ undone }: { undone?: () => void } = {}
): Promise<void> {
	const write = await items.putAssetId(itemId, assetId);
	refreshAfterItemWrite();
	undoableToast(`${write.assetId} is on this item`, {
		run: async () => {
			await items.restoreAssetId(itemId, write);
			refreshAfterItemWrite();
			undone?.();
		},
		undone: `Undone: ${write.assetId} is off this item`,
	});
}
