import { describe, expect, it, vi, type Mock } from 'vitest';
import {
	focusSearch,
	handleShortcutKeydown,
	isSearchShortcut,
	isTypingTarget,
	registerSearchTarget,
	searchHref,
	type SearchTarget,
} from './shortcuts';

const el = (tagName: string, extra: Record<string, unknown> = {}) => ({ tagName, ...extra });
const key = (k: string, extra: Record<string, unknown> = {}) => ({
	key: k,
	ctrlKey: false,
	metaKey: false,
	altKey: false,
	defaultPrevented: false,
	isComposing: false,
	target: el('BODY'),
	preventDefault: vi.fn(),
	...extra,
});
const target = (visible = true): SearchTarget & { focus: Mock; select: Mock } => ({
	focus: vi.fn(),
	select: vi.fn(),
	isConnected: true,
	getClientRects: () => (visible ? [{}] : []) as unknown as DOMRectList,
});

describe('isTypingTarget', () => {
	it('is true for text fields, textareas, selects and contenteditable', () => {
		expect(isTypingTarget(el('INPUT', { type: 'text' }) as never)).toBe(true);
		expect(isTypingTarget(el('INPUT', { type: 'search' }) as never)).toBe(true);
		expect(isTypingTarget(el('TEXTAREA') as never)).toBe(true);
		expect(isTypingTarget(el('SELECT') as never)).toBe(true);
		expect(isTypingTarget(el('DIV', { isContentEditable: true }) as never)).toBe(true);
	});

	it('is false for buttons, checkboxes, links and the page', () => {
		expect(isTypingTarget(el('INPUT', { type: 'checkbox' }) as never)).toBe(false);
		expect(isTypingTarget(el('INPUT', { type: 'button' }) as never)).toBe(false);
		expect(isTypingTarget(el('BUTTON') as never)).toBe(false);
		expect(isTypingTarget(el('A') as never)).toBe(false);
		expect(isTypingTarget(null)).toBe(false);
	});
});

describe('isSearchShortcut', () => {
	it('accepts a bare slash', () => {
		expect(isSearchShortcut(key('/') as never)).toBe(true);
	});

	it('ignores slash while typing in a field', () => {
		expect(isSearchShortcut(key('/', { target: el('INPUT', { type: 'text' }) }) as never)).toBe(
			false
		);
		expect(isSearchShortcut(key('/', { target: el('TEXTAREA') }) as never)).toBe(false);
	});

	it('ignores other keys, modifiers, handled and composing events', () => {
		expect(isSearchShortcut(key('a') as never)).toBe(false);
		expect(isSearchShortcut(key('/', { ctrlKey: true }) as never)).toBe(false);
		expect(isSearchShortcut(key('/', { metaKey: true }) as never)).toBe(false);
		expect(isSearchShortcut(key('/', { altKey: true }) as never)).toBe(false);
		expect(isSearchShortcut(key('/', { defaultPrevented: true }) as never)).toBe(false);
		expect(isSearchShortcut(key('/', { isComposing: true }) as never)).toBe(false);
	});
});

describe('search target registry', () => {
	it('focuses and selects the registered target; false when none', () => {
		expect(focusSearch()).toBe(false);
		const t = target();
		const off = registerSearchTarget(t);
		expect(focusSearch()).toBe(true);
		expect(t.focus).toHaveBeenCalled();
		expect(t.select).toHaveBeenCalled();
		off();
		expect(focusSearch()).toBe(false);
	});

	it('prefers the newest page target', () => {
		const a = target();
		const b = target();
		const offA = registerSearchTarget(a);
		const offB = registerSearchTarget(b);
		focusSearch();
		expect(b.focus).toHaveBeenCalled();
		expect(a.focus).not.toHaveBeenCalled();
		offB();
		focusSearch();
		expect(a.focus).toHaveBeenCalled();
		offA();
	});

	it('prefers the top bar field over page fields', () => {
		const page = target();
		const bar = target();
		const offBar = registerSearchTarget(bar, { primary: true });
		const offPage = registerSearchTarget(page);
		focusSearch();
		expect(bar.focus).toHaveBeenCalled();
		expect(page.focus).not.toHaveBeenCalled();
		offBar();
		offPage();
	});

	it('skips hidden and detached targets', () => {
		const hidden = target(false);
		const gone = { ...target(), isConnected: false };
		const shown = target();
		const offs = [
			registerSearchTarget(shown),
			registerSearchTarget(hidden),
			registerSearchTarget(gone),
		];
		focusSearch();
		expect(shown.focus).toHaveBeenCalled();
		expect(hidden.focus).not.toHaveBeenCalled();
		offs.forEach((o) => o());
	});
});

describe('handleShortcutKeydown', () => {
	it('focuses search and swallows the slash', () => {
		const t = target();
		const off = registerSearchTarget(t);
		const e = key('/');
		expect(handleShortcutKeydown(e as never)).toBe(true);
		expect(e.preventDefault).toHaveBeenCalled();
		expect(t.focus).toHaveBeenCalled();
		off();
	});

	it('leaves the slash alone while typing or when no field is registered', () => {
		const t = target();
		const off = registerSearchTarget(t);
		const typing = key('/', { target: el('INPUT', { type: 'text' }) });
		expect(handleShortcutKeydown(typing as never)).toBe(false);
		expect(typing.preventDefault).not.toHaveBeenCalled();
		off();
		const free = key('/');
		expect(handleShortcutKeydown(free as never)).toBe(false);
		expect(free.preventDefault).not.toHaveBeenCalled();
	});
});

describe('searchHref', () => {
	it('opens Search with the trimmed query', () => {
		expect(searchHref('  cable box ')).toBe('/search?q=cable%20box');
		expect(searchHref('a&b')).toBe('/search?q=a%26b');
	});

	it('opens Search bare for an empty query', () => {
		expect(searchHref('   ')).toBe('/search');
	});
});
