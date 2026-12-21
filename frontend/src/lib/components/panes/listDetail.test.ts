import { describe, expect, it } from 'vitest';
import { paneKeyAction, paneMode, type PaneKey } from './listDetail';

const ids = ['drill', 'saw', 'kettle'];

function key(k: string, over: Partial<PaneKey> = {}): PaneKey {
	return { key: k, target: 'none', ...over };
}

describe('paneMode', () => {
	it('is the plain list below 1024px, the detail in place of the list to 1280px, side by side from 1280px', () => {
		expect(paneMode({ wide: false, split: false })).toBe('single');
		expect(paneMode({ wide: true, split: false })).toBe('stack');
		expect(paneMode({ wide: true, split: true })).toBe('split');
	});
});

describe('paneKeyAction', () => {
	it('Down opens the first result when none is open, then the next one', () => {
		expect(paneKeyAction(key('ArrowDown'), { ids, openId: null })).toEqual({
			kind: 'open',
			id: 'drill',
		});
		expect(paneKeyAction(key('ArrowDown'), { ids, openId: 'drill' })).toEqual({
			kind: 'open',
			id: 'saw',
		});
	});

	it('Up opens the result before; at either end nothing happens', () => {
		expect(paneKeyAction(key('ArrowUp'), { ids, openId: 'saw' })).toEqual({
			kind: 'open',
			id: 'drill',
		});
		expect(paneKeyAction(key('ArrowUp'), { ids, openId: 'drill' })).toBeNull();
		expect(paneKeyAction(key('ArrowDown'), { ids, openId: 'kettle' })).toBeNull();
	});

	it('Up / Down start from the first result when the open item left the list', () => {
		expect(paneKeyAction(key('ArrowDown'), { ids, openId: 'gone-elsewhere' })).toEqual({
			kind: 'open',
			id: 'drill',
		});
		expect(paneKeyAction(key('ArrowDown'), { ids: [], openId: null })).toBeNull();
	});

	it('Up / Down work from the search field too', () => {
		expect(paneKeyAction(key('ArrowDown', { target: 'field' }), { ids, openId: null })).toEqual({
			kind: 'open',
			id: 'drill',
		});
	});

	it('Enter on the open row (or with nothing focused) opens the item page', () => {
		expect(paneKeyAction(key('Enter', { target: 'openRow' }), { ids, openId: 'saw' })).toEqual({
			kind: 'page',
			id: 'saw',
		});
		expect(paneKeyAction(key('Enter'), { ids, openId: 'saw' })).toEqual({
			kind: 'page',
			id: 'saw',
		});
	});

	it('Enter leaves other buttons and the field alone, and does nothing with no pane open', () => {
		expect(paneKeyAction(key('Enter', { target: 'control' }), { ids, openId: 'saw' })).toBeNull();
		expect(paneKeyAction(key('Enter', { target: 'field' }), { ids, openId: 'saw' })).toBeNull();
		expect(paneKeyAction(key('Enter'), { ids, openId: null })).toBeNull();
	});

	it('Esc closes the pane, and clears the field when none is open', () => {
		expect(paneKeyAction(key('Escape'), { ids, openId: 'saw' })).toEqual({ kind: 'close' });
		expect(paneKeyAction(key('Escape', { target: 'field' }), { ids, openId: null })).toEqual({
			kind: 'clear',
		});
	});

	it('/ brings the list (and its field) back while the detail stands in for it', () => {
		expect(paneKeyAction(key('/'), { ids, openId: 'saw', mode: 'stack' })).toEqual({
			kind: 'search',
		});
		// Side by side the field is on screen: the shell's own `/` shortcut reaches it.
		expect(paneKeyAction(key('/'), { ids, openId: 'saw', mode: 'split' })).toBeNull();
		expect(
			paneKeyAction(key('/', { target: 'field' }), { ids, openId: 'saw', mode: 'stack' })
		).toBeNull();
	});

	it('keys typed into another field, with a modifier, already handled or under a dialog do nothing', () => {
		const ctx = { ids, openId: 'saw' };
		expect(paneKeyAction(key('ArrowDown', { target: 'typing' }), ctx)).toBeNull();
		expect(paneKeyAction(key('Escape', { target: 'typing' }), ctx)).toBeNull();
		expect(paneKeyAction(key('ArrowDown', { modifier: true }), ctx)).toBeNull();
		expect(paneKeyAction(key('Escape', { handled: true }), ctx)).toBeNull();
		expect(paneKeyAction(key('Escape', { modal: true }), ctx)).toBeNull();
	});

	it('x toggles the open row, and does nothing with none open or while typing', () => {
		expect(paneKeyAction(key('x', { target: 'openRow' }), { ids, openId: 'saw' })).toEqual({
			kind: 'toggle',
			id: 'saw',
		});
		expect(paneKeyAction(key('x'), { ids, openId: null })).toBeNull();
		expect(paneKeyAction(key('x', { target: 'typing' }), { ids, openId: 'saw' })).toBeNull();
		expect(paneKeyAction(key('x', { modifier: true }), { ids, openId: 'saw' })).toBeNull();
	});
});
