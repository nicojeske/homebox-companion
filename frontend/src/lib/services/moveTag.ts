/**
 * Move tag here (spec #39): take an asset tag number off the item or location that holds it
 * and put it on this item, with an Undo. The server does both writes as one operation (and
 * puts the first back if the second fails); Undo is one operation too. For an item that does
 * not exist yet (Capture, Review) the move waits for the item's creation (`submission`).
 */
import { items } from '$lib/api/items';
import { formatAssetId } from '$lib/utils/assetId';
import { undoableToast } from './undoableToast';

/**
 * Move `assetId` here from its holder. Throws (the server's message) when it cannot be moved.
 * `onUndone` gets the Asset ID the field should show again (null = empty) after a successful Undo.
 */
export async function moveTag(
	assetId: string,
	itemId: string,
	onUndone?: (previous: string | null) => void
): Promise<void> {
	const move = await items.moveAssetId(assetId, itemId);
	undoableToast(`Moved ${move.assetId} from ${move.holder.name}`, {
		run: async () => {
			await items.restoreAssetIdMove(move, itemId);
			onUndone?.(move.previousAssetId > 0 ? formatAssetId(move.previousAssetId) : null);
		},
		undone: `Undone: ${move.assetId} is back on ${move.holder.name}`,
	});
}
