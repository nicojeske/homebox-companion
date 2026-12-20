import { describe, expect, it, vi } from 'vitest';

vi.mock('$app/paths', () => ({ resolve: (p: string) => p }));
vi.mock('$lib/stores/ui.svelte', () => ({ showToast: vi.fn() }));
vi.mock('$lib/utils/routeGuard', () => ({ STATUS_TO_ROUTE: { idle: '/location' } }));

import {
	activePhoneSlot,
	getNavItems,
	headerTitle,
	phoneNav,
	type NavContext,
	type TabSlot,
} from './config';

const ids = (items: { id: string }[]) => items.map((i) => i.id);

const touch: NavContext = { deviceKind: 'touch', demo: false, scanShelfHref: '/location' };
const mouse: NavContext = { ...touch, deviceKind: 'mouse' };

/** One word per slot: the entry id, 'disc:<id>', 'empty' or 'more'. */
const slots = (tabs: TabSlot[]) =>
	tabs.map((t) =>
		t.kind === 'tab' ? t.entry.id : t.kind === 'disc' ? `disc:${t.entry.id}` : t.kind
	);

describe('phoneNav tab bar', () => {
	it('on a touch phone: Home, Search, Scan disc, empty slot, More', () => {
		expect(slots(phoneNav(touch).tabs)).toEqual(['home', 'search', 'disc:scan', 'empty', 'more']);
	});

	it('Search opens Browse and the disc opens /scan', () => {
		const [, search, disc] = phoneNav(touch).tabs;
		expect(search.kind === 'tab' && search.entry.href).toBe('/browse');
		expect(disc.kind === 'disc' && disc.entry.href).toBe('/scan');
	});

	it('on a mouse device the centre slot is empty and nothing scans', () => {
		const nav = phoneNav(mouse);
		expect(slots(nav.tabs)).toEqual(['home', 'search', 'empty', 'empty', 'more']);
		expect(ids(nav.more)).not.toContain('scan');
	});
});

describe('phoneNav More sheet', () => {
	it('on touch: Move things, Scan a shelf, Chat, Settings', () => {
		expect(phoneNav(touch).more.map((e) => e.label)).toEqual([
			'Move things',
			'Scan a shelf',
			'Chat',
			'Settings',
		]);
	});

	it('on mouse: only Chat and Settings', () => {
		expect(ids(phoneNav(mouse).more)).toEqual(['chat', 'settings']);
	});

	it('Scan a shelf resumes the onboarding where the scan workflow is', () => {
		const shelf = phoneNav({ ...touch, scanShelfHref: '/review' }).more.find(
			(e) => e.id === 'scanShelf'
		);
		expect(shelf?.href).toBe('/review');
	});

	it('Chat is disabled in demo mode, with a reason', () => {
		const chat = (demo: boolean) => phoneNav({ ...touch, demo }).more.find((e) => e.id === 'chat');
		expect(chat(false)?.disabled).toBe(false);
		expect(chat(true)?.disabled).toBe(true);
		expect(chat(true)?.disabledMessage).toMatch(/demo mode/);
	});
});

describe('activePhoneSlot', () => {
	const active = (path: string, ctx = touch) => {
		const nav = phoneNav(ctx);
		const i = activePhoneSlot(path, nav);
		return i === null ? null : slots(nav.tabs)[i];
	};

	it('Home is active only on / itself', () => {
		expect(active('/')).toBe('home');
		expect(active('/login')).toBeNull();
	});

	it('Search stays active on Browse and the item page', () => {
		expect(active('/browse')).toBe('search');
		expect(active('/items/abc-123')).toBe('search');
	});

	it('matches whole path segments only', () => {
		expect(active('/itemsx')).toBeNull();
	});

	it('the disc owns /scan on touch', () => {
		expect(active('/scan')).toBe('disc:scan');
	});

	it('More is active on any screen listed in the More sheet', () => {
		expect(active('/relocate')).toBe('more');
		expect(active('/capture')).toBe('more');
		expect(active('/chat')).toBe('more');
		expect(active('/settings')).toBe('more');
	});

	it('on mouse, screens that only exist on touch light no tab', () => {
		expect(active('/scan', mouse)).toBeNull();
		expect(active('/relocate', mouse)).toBeNull();
		expect(active('/chat', mouse)).toBe('more');
	});
});

describe('headerTitle', () => {
	it('names the destination the screen belongs to', () => {
		expect(headerTitle('/')).toBe('Home');
		expect(headerTitle('/browse')).toBe('Search');
		expect(headerTitle('/relocate')).toBe('Move things');
		expect(headerTitle('/review')).toBe('Scan a shelf');
		expect(headerTitle('/settings')).toBe('Settings');
	});

	it('calls the item page Item', () => {
		expect(headerTitle('/items/abc-123')).toBe('Item');
	});

	it('falls back to the app name', () => {
		expect(headerTitle('/somewhere-else')).toBe('Homebox');
	});
});

describe('getNavItems', () => {
	it('keeps Scan and Move on a touch device', () => {
		expect(ids(getNavItems('/location', false, 'touch'))).toEqual(
			expect.arrayContaining(['scan', 'move', 'browse', 'chat', 'settings'])
		);
	});

	it('hides Scan and Move on a mouse device', () => {
		expect(ids(getNavItems('/location', false, 'mouse')).sort()).toEqual([
			'browse',
			'chat',
			'settings',
		]);
	});
});
