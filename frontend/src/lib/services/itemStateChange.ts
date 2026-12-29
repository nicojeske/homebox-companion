/**
 * The toast-with-Undo of every item state change (spec #40, State changes): make the change
 * through the server's item state service, then toast its words ("Returned", "Lent to Jonas")
 * with an Undo that writes the change's snapshot back (`POST /items/{id}/state/undo`). Lend,
 * Gone, Not gone after all and Move call this with their own API call; the item page passes
 * `onChanged` to reload once an Undo went through. Quick-add's Update this item (`FromDraft`, which
 * also uploads photos and so toasts on its own) shares `refreshAfterItemWrite`.
 */
import { cleanupCounts } from '$lib/cleanup/counts.svelte';
import { items, type StateChangeResult } from '$lib/api/items';
import { searchCounts } from '$lib/search/counts.svelte';
import { searchState } from '$lib/search/searchState.svelte';
import { itemWriteSignal } from './itemWriteSignal.svelte';
import { undoableToast } from './undoableToast';

/**
 * What the screens re-read after a state-changing write or its Undo (spec #41, Counts): the
 * Lent out / Gone counts, the Cleanup total and an open Search. Every path that writes an item calls
 * this, itself or through a helper that does: `changeItemState` below, `tagItem`, `addItemPhotos`.
 * Chat approvals have their own (`chatToolRefresh.ts`). It also tells the open item view (`itemWriteSignal`) to read its item again.
 */
export function refreshAfterItemWrite(): void {
	itemWriteSignal.bump();
	void searchCounts.refresh();
	void cleanupCounts.refresh();
	searchState.revalidate();
}

/**
 * Make the change; throws (the server's message) when it is refused, and then toasts nothing.
 * Returns the result and the Undo toast's id (to take the toast away once it no longer fits).
 * `undone` words the toast after an Undo where "Undone: <message>" would mislead.
 */
export async function changeItemState(
	itemId: string,
	change: (itemId: string) => Promise<StateChangeResult>,
	onChanged: () => unknown,
	undone?: (result: StateChangeResult) => string
): Promise<{ result: StateChangeResult; toastId: number }> {
	const result = await change(itemId);
	refreshAfterItemWrite();
	const toastId = undoableToast(result.message, {
		run: async () => {
			await items.undoState(itemId, result.undo);
			refreshAfterItemWrite();
			onChanged();
		},
		undone: undone?.(result) ?? `Undone: ${result.message}`,
	});
	return { result, toastId };
}
