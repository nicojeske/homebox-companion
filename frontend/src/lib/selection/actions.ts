/**
 * The bulk actions the selection bars offer (spec #44, Selection) and where each sits. The bars
 * only draw them and report a press as `onaction(id)`: what an action does is the bulk runner's
 * (`services/bulkRunner.svelte.ts`), plugged in by the screen's `BulkActions` controller.
 */

export type BulkActionId =
	| 'move'
	| 'lend'
	| 'gone'
	| 'returned'
	| 'notGone'
	| 'addTag'
	| 'removeTag'
	| 'print'
	| 'delete'
	/** Cleanup lists only: Dismiss · reason, labelled by the list's kind (`dismissLabel`). */
	| 'dismiss';

/** Called with the pressed action; the screen decides what runs on its selection. */
export type BulkActionHandler = (id: BulkActionId) => void | Promise<void>;

/** What the phone bar shows, in order; the rest is behind the ⋯ sheet. */
export const PHONE_BAR_ACTIONS: readonly BulkActionId[] = ['move', 'lend', 'gone', 'print'];
export const PHONE_MORE_ACTIONS: readonly BulkActionId[] = [
	'returned',
	'notGone',
	'addTag',
	'removeTag',
	'delete',
];
/** The desk bar's Line buttons, in order; Delete follows the spacer, in Late Red. */
export const DESK_BAR_ACTIONS: readonly BulkActionId[] = [
	'move',
	'lend',
	'gone',
	'returned',
	'notGone',
	'addTag',
	'removeTag',
	'print',
];

const LABELS: Record<BulkActionId, string> = {
	move: 'Move',
	lend: 'Lend',
	gone: 'Gone',
	returned: 'Returned',
	notGone: 'Not gone after all',
	addTag: 'Add tag',
	removeTag: 'Remove tag',
	print: 'Print',
	delete: 'Delete',
	dismiss: 'Dismiss',
};

/** The button label; the desk bar says "Print tags" where the phone says "Print". */
export function actionLabel(id: BulkActionId, bar: 'phone' | 'desk'): string {
	return id === 'print' && bar === 'desk' ? 'Print tags' : LABELS[id];
}

/** "12 selected". */
export function selectedLabel(count: number): string {
	return `${count} selected`;
}
