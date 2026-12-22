/**
 * The toasts with an Undo. `undoableToast`: the one a reversible write shows (Tag an existing item, Put on an existing item, Move tag
 * here): a success message with an Undo that runs the reversal, then says it is undone, or why
 * it could not be. `notify`: a change on this screen only (a form, the shelf session), whose Undo
 * is instant and needs no answer. Toasts live in the UI store, so they outlive the page.
 */
import { showToast, type ToastAction } from '$lib/stores/ui.svelte';
import { errorMessage } from '$lib/utils/errorMessage';

/** How long the Undo toast stays: longer than a plain toast, so there is time to reach it. */
export const UNDO_TOAST_MS = 10_000;

/** A toast's Undo button; the toast stays beside the ones that come after it. */
export function undoAction(run: () => void): ToastAction {
	return { label: 'Undo', run, undoes: true };
}

/** Say what changed, with Undo when it can be taken back. Returns the toast's id. */
export function notify(message: string, undo?: () => void): number {
	return showToast(
		message,
		'success',
		UNDO_TOAST_MS,
		undo ? { action: undoAction(undo) } : undefined
	);
}

export function undoableToast(
	message: string,
	undo: { run: () => Promise<unknown>; undone: string }
): number {
	return showToast(message, 'success', UNDO_TOAST_MS, {
		action: undoAction(async () => {
			try {
				await undo.run();
				showToast(undo.undone, 'info');
			} catch (err) {
				showToast(`Could not undo: ${errorMessage(err, 'something went wrong')}`, 'error');
			}
		}),
	});
}
