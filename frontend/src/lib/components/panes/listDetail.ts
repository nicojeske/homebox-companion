/**
 * The rules of the list-and-detail layout (DESIGN.md, Cabinet panes > List and detail; spec #41,
 * Desktop panes), apart from the DOM so they can be tested: which layout a width gets, and what a
 * key does. `ListDetail.svelte` applies them.
 */

/**
 * - `single`: below 1024px, the list only; opening a row goes to the item page.
 * - `stack`: 1024 to 1280px, the detail takes the list's place, with Back to return.
 * - `split`: from 1280px, the list pane and the detail pane side by side.
 */
export type PaneMode = 'single' | 'stack' | 'split';

/** From this width the list and the detail sit side by side. */
export const SPLIT_LAYOUT_QUERY = '(min-width: 1280px)';

/** `wide`: the 1024px desk shell (`device.isWide`); `split`: `SPLIT_LAYOUT_QUERY` matches. */
export function paneMode({ wide, split }: { wide: boolean; split: boolean }): PaneMode {
	if (!wide) return 'single';
	return split ? 'split' : 'stack';
}

/** A keystroke, as far as the panes care. */
export interface PaneKey {
	key: string;
	/**
	 * Where it was typed: the list's search `field`, another field (`typing`), the `openRow`,
	 * another button or link (`control`), or nothing in particular (`none`, the page itself).
	 */
	target: 'field' | 'typing' | 'openRow' | 'control' | 'none';
	/** Ctrl, Meta or Alt held (or an IME composing). */
	modifier?: boolean;
	/** Something else already handled it (`defaultPrevented`). */
	handled?: boolean;
	/** A dialog or sheet is open over the page: its keys are its own. */
	modal?: boolean;
}

export type PaneKeyAction =
	| { kind: 'open'; id: string }
	| { kind: 'page'; id: string }
	| { kind: 'close' }
	| { kind: 'clear' }
	| { kind: 'search' }
	| { kind: 'toggle'; id: string }
	| null;

/**
 * What a key does (spec #41, Desktop panes > Keyboard): Up / Down open the result before / after
 * the open one (the first when none is), Enter opens the open one's item page, Esc closes the
 * detail or, with none open, clears the field. `x` ticks or unticks the open row (the selection, spec #44). `/` brings the list back first when the detail
 * stands in for it (`stack`); otherwise the shell's `/` shortcut focuses the field.
 */
export function paneKeyAction(
	k: PaneKey,
	{
		ids,
		openId,
		mode = 'split',
	}: { ids: readonly string[]; openId: string | null; mode?: PaneMode }
): PaneKeyAction {
	if (k.modifier || k.handled || k.modal || k.target === 'typing') return null;
	switch (k.key) {
		case 'ArrowDown':
		case 'ArrowUp': {
			if (ids.length === 0) return null;
			const at = openId === null ? -1 : ids.indexOf(openId);
			if (at === -1) return { kind: 'open', id: ids[0] };
			const next = at + (k.key === 'ArrowDown' ? 1 : -1);
			return next < 0 || next >= ids.length ? null : { kind: 'open', id: ids[next] };
		}
		case 'Enter':
			return openId !== null && (k.target === 'openRow' || k.target === 'none')
				? { kind: 'page', id: openId }
				: null;
		case 'Escape':
			return openId !== null ? { kind: 'close' } : { kind: 'clear' };
		case '/':
			return openId !== null && mode === 'stack' && k.target !== 'field'
				? { kind: 'search' }
				: null;
		case 'x':
			return openId !== null && k.target !== 'field' ? { kind: 'toggle', id: openId } : null;
		default:
			return null;
	}
}
