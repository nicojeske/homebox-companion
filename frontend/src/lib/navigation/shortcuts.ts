/**
 * Keyboard shortcuts of the shell (spec #37).
 *
 * - `/` focuses the search field, unless the user is typing in another field.
 * - Esc closes the open dialog, sheet or overlay: each of Modal, ConfirmDialog, FullscreenPanel,
 *   the More sheet, the QR camera view and the photo editors listens for it itself while open.
 * - Enter submits forms: the browser does it for a `<form>` with a submit button.
 *
 * Which field `/` reaches: the desktop top bar's field when it is on screen, else the newest
 * search input a page registered. A page with a search field registers it:
 *
 * ```svelte
 * <script lang="ts">
 * 	import { registerSearchTarget } from '$lib/navigation/shortcuts';
 * 	let input = $state<HTMLInputElement>();
 * 	$effect(() => (input ? registerSearchTarget(input) : undefined)); // unregisters on unmount
 * </script>
 * <input bind:this={input} type="search" />
 * ```
 */

/** The part of an input the shortcut needs. */
export interface SearchTarget {
	focus(): void;
	select?(): void;
	isConnected: boolean;
	getClientRects?(): DOMRectList;
}

const NON_TEXT_INPUTS = new Set([
	'button',
	'checkbox',
	'radio',
	'submit',
	'reset',
	'image',
	'file',
	'range',
	'color',
]);

/** Whether keystrokes on `el` are text going into a field (so `/` must stay a character). */
export function isTypingTarget(el: EventTarget | null): boolean {
	const t = el as { tagName?: string; type?: string; isContentEditable?: boolean } | null;
	if (!t?.tagName) return false;
	if (t.isContentEditable) return true;
	const tag = t.tagName.toUpperCase();
	if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
	if (tag === 'INPUT') return !NON_TEXT_INPUTS.has((t.type ?? 'text').toLowerCase());
	return false;
}

/** Whether `e` is the bare `/` that asks for the search field. */
export function isSearchShortcut(
	e: Pick<
		KeyboardEvent,
		'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'defaultPrevented' | 'isComposing' | 'target'
	>
): boolean {
	return (
		e.key === '/' &&
		!e.ctrlKey &&
		!e.metaKey &&
		!e.altKey &&
		!e.defaultPrevented &&
		!e.isComposing &&
		!isTypingTarget(e.target)
	);
}

const primaryTargets: SearchTarget[] = [];
const pageTargets: SearchTarget[] = [];

/**
 * Register a search input as a `/` target; returns the function that unregisters it. The desktop
 * top bar passes `primary` so it wins over a page's own field there.
 */
export function registerSearchTarget(
	el: SearchTarget,
	options: { primary?: boolean } = {}
): () => void {
	const list = options.primary ? primaryTargets : pageTargets;
	list.push(el);
	return () => {
		const i = list.lastIndexOf(el);
		if (i !== -1) list.splice(i, 1);
	};
}

function usable(el: SearchTarget): boolean {
	return el.isConnected && (el.getClientRects ? el.getClientRects().length > 0 : true);
}

/** Focus the best registered search field. Returns false when there is none on screen. */
export function focusSearch(): boolean {
	const el = [...primaryTargets.slice().reverse(), ...pageTargets.slice().reverse()].find(usable);
	if (!el) return false;
	el.focus();
	el.select?.();
	return true;
}

/** `keydown` handler for the window: `/` focuses search. Returns whether it acted. */
export function handleShortcutKeydown(e: KeyboardEvent): boolean {
	if (!isSearchShortcut(e) || !focusSearch()) return false;
	e.preventDefault();
	return true;
}

/** The query string that opens Search on `query`: `''` when empty, else `?q=...`. */
export function searchQuery(query: string): string {
	const q = query.trim();
	return q ? `?q=${encodeURIComponent(q)}` : '';
}

/** Where a top-bar search goes: Search (Browse today) with the query. */
export function searchHref(query: string): string {
	return `/browse${searchQuery(query)}`;
}
