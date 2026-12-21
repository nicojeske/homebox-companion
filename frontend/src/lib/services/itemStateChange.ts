/**
 * The toast-with-Undo of every item state change (spec #40, State changes): make the change
 * through the server's item state service, then toast its words ("Returned", "Lent to Jonas")
 * with an Undo that writes the change's snapshot back (`POST /items/{id}/state/undo`). Lend,
 * Gone, Not gone after all and Move call this with their own API call; the item page passes
 * `onChanged` to reload once an Undo went through.
 */
import { items, type StateChangeResult } from '$lib/api/items';
import { undoableToast } from './undoableToast';

/** Make the change; throws (the server's message) when it is refused, and then toasts nothing. */
export async function changeItemState(
	itemId: string,
	change: (itemId: string) => Promise<StateChangeResult>,
	onChanged: () => unknown
): Promise<StateChangeResult> {
	const result = await change(itemId);
	undoableToast(result.message, {
		run: async () => {
			await items.undoState(itemId, result.undo);
			onChanged();
		},
		undone: `Undone: ${result.message}`,
	});
	return result;
}
