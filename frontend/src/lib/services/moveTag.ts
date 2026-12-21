/**
 * Move tag here (spec #39): take an asset tag number off the item or location that holds it
 * and put it on this item, with an Undo. The server does both writes as one operation (and
 * puts the first back if the second fails); Undo is one operation too. When the item does not
 * exist yet (Capture, Review) only the old holder is cleared and the field keeps the number.
 */
import { items } from '$lib/api/items';
import { showToast } from '$lib/stores/ui.svelte';
import { errorMessage } from '$lib/utils/errorMessage';
import { formatAssetId } from '$lib/utils/assetId';
import { UNDO_TOAST_MS } from './tagItem';

/**
 * Move `assetId` here from its holder. Throws (the server's message) when it cannot be moved.
 * `onUndone` gets the Asset ID the field should show again (null = empty) after a successful Undo.
 */
export async function moveTag(
	assetId: string,
	itemId: string | undefined,
	onUndone?: (previous: string | null) => void
): Promise<void> {
	const move = await items.moveAssetId(assetId, itemId);
	showToast(`Moved ${move.assetId} from ${move.holder.name}`, 'success', UNDO_TOAST_MS, {
		action: {
			label: 'Undo',
			run: async () => {
				try {
					await items.restoreAssetIdMove(move, itemId);
					onUndone?.(move.previousAssetId > 0 ? formatAssetId(move.previousAssetId) : null);
					showToast(`Undone: ${move.assetId} is back on ${move.holder.name}`, 'info');
				} catch (err) {
					showToast(`Could not undo: ${errorMessage(err, 'something went wrong')}`, 'error');
				}
			},
		},
	});
}
