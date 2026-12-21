/**
 * The toast a reversible write shows (Tag an existing item, Put on an existing item, Move tag
 * here): a success message with an Undo that runs the reversal, then says it is undone, or why
 * it could not be. The toast lives in the UI store, so it outlives the page that wrote.
 */
import { showToast } from '$lib/stores/ui.svelte';
import { errorMessage } from '$lib/utils/errorMessage';

/** How long the Undo toast stays: longer than a plain toast, so there is time to reach it. */
export const UNDO_TOAST_MS = 10_000;

export function undoableToast(
	message: string,
	undo: { run: () => Promise<unknown>; undone: string }
): number {
	return showToast(message, 'success', UNDO_TOAST_MS, {
		action: {
			label: 'Undo',
			run: async () => {
				try {
					await undo.run();
					showToast(undo.undone, 'info');
				} catch (err) {
					showToast(`Could not undo: ${errorMessage(err, 'something went wrong')}`, 'error');
				}
			},
		},
	});
}
