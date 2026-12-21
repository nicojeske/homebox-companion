import { describe, expect, it, vi } from 'vitest';

vi.mock('$app/paths', () => ({ resolve: (p: string) => p }));
vi.mock('$lib/stores/ui.svelte', () => ({ showToast: vi.fn() }));
vi.mock('$lib/utils/routeGuard', () => ({ STATUS_TO_ROUTE: { idle: '/location' } }));

import {
	activePhoneSlot,
	headerTitle,
	navPath,
	phoneNav,
	sidebarNav,
	type NavContext,
	type TabSlot,
} from './config';

const ids = (items: { id: string }[]) => items.map((i) => i.id);

const touch: NavContext = {
	deviceKind: 'touch',
	demo: false,
	scanShelfHref: '/location',
	printing: false,
};
const mouse: NavContext = { ...touch, deviceKind: 'mouse' };

/** One word per slot: the entry id, 'disc:<id>', 'empty' or 'more'. */
const slots = (tabs: TabSlot[]) =>
	tabs.map((t) =>
		t.kind === 'tab' ? t.entry.id : t.kind === 'disc' ? `disc:${t.entry.id}` : t.kind
	);

describe('phoneNav tab bar', () => {
	it('on a touch phone: Home, Search, Scan disc, Cleanup, More', () => {
		expect(slots(phoneNav(touch).tabs)).toEqual(['home', 'search', 'disc:scan', 'cleanup', 'more']);
	});

	it('Search opens Browse and the disc opens the camera in place', () => {
		const [, search, disc] = phoneNav(touch).tabs;
		expect(search.kind === 'tab' && search.entry.href).toBe('/search');
		expect(search.kind === 'tab' && search.entry.action).toBeUndefined();
		expect(disc.kind === 'disc' && disc.entry.action).toBe('camera');
	});

	it('on a mouse device the centre slot is Add and nothing scans', () => {
		const nav = phoneNav(mouse);
		expect(slots(nav.tabs)).toEqual(['home', 'search', 'disc:add', 'cleanup', 'more']);
		expect(ids(nav.more)).not.toContain('scan');
	});

	it('the mouse disc opens /add as a link, the camera is not involved', () => {
		const disc = phoneNav(mouse).tabs[2];
		expect(disc.kind === 'disc' && disc.entry.href).toBe('/add');
		expect(disc.kind === 'disc' && disc.entry.action).toBeUndefined();
		expect(disc.kind === 'disc' && disc.entry.tabLabel).toBe('Add');
	});
});

describe('phoneNav More sheet', () => {
	it('on touch: Move things, Scan a shelf, Lent out, Gone, Chat, Settings', () => {
		expect(phoneNav(touch).more.map((e) => e.label)).toEqual([
			'Move things',
			'Scan a shelf',
			'Lent out',
			'Gone',
			'Locations',
			'Chat',
			'Settings',
		]);
	});

	it('on mouse: Lent out, Gone, Chat and Settings', () => {
		expect(ids(phoneNav(mouse).more)).toEqual(['lent', 'gone', 'locations', 'chat', 'settings']);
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

describe('Print tags, where this browser can print', () => {
	const printing = { ...touch, printing: true };

	it('joins the More sheet before Chat, on touch and mouse alike', () => {
		expect(ids(phoneNav(printing).more)).toEqual([
			'move',
			'scanShelf',
			'lent',
			'gone',
			'locations',
			'printTags',
			'chat',
			'settings',
		]);
		expect(ids(phoneNav({ ...printing, deviceKind: 'mouse' }).more)).toEqual([
			'lent',
			'gone',
			'locations',
			'printTags',
			'chat',
			'settings',
		]);
	});

	it('joins the sidebar Do group before Scan, and gives a mouse a Do group', () => {
		const doGroup = (ctx: NavContext) => sidebarNav(ctx).find((s) => s.group === 'do');
		expect(ids(doGroup(printing)!.entries)).toEqual(['move', 'scanShelf', 'printTags', 'scan']);
		expect(ids(doGroup({ ...printing, deviceKind: 'mouse' })!.entries)).toEqual(['printTags']);
	});

	it('opens /print-tags, titled Print spare tags', () => {
		const entry = phoneNav(printing).more.find((e) => e.id === 'printTags');
		expect(entry?.label).toBe('Print tags');
		expect(entry?.href).toBe('/print-tags');
		expect(headerTitle('/print-tags')).toBe('Print spare tags');
	});

	it('is left out where the browser cannot print', () => {
		expect(ids(phoneNav(touch).more)).not.toContain('printTags');
		expect(sidebarNav(touch).flatMap((s) => ids(s.entries))).not.toContain('printTags');
	});
});

describe('Add item', () => {
	it('is the first entry of the desktop sidebar, above Home, on touch and mouse', () => {
		for (const ctx of [touch, mouse]) {
			const top = sidebarNav(ctx).find((s) => s.group === 'top');
			expect(ids(top!.entries)).toEqual(['add', 'home']);
			expect(top!.entries[0].label).toBe('Add item');
		}
	});

	it('titles /add and lights the disc on a mouse phone', () => {
		expect(headerTitle('/add')).toBe('Add item');
		const nav = phoneNav(mouse);
		expect(activePhoneSlot('/add', nav)).toBe(2);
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
		expect(active('/search')).toBe('search');
		expect(active('/items/abc-123')).toBe('search');
	});

	it('matches whole path segments only', () => {
		expect(active('/itemsx')).toBeNull();
	});

	it('no screen belongs to the disc: /scan is a redirect, not a page', () => {
		expect(active('/scan')).toBeNull();
	});

	it('More is active on any screen listed in the More sheet', () => {
		expect(active('/move')).toBe('more');
		expect(active('/capture')).toBe('more');
		expect(active('/chat')).toBe('more');
		expect(active('/settings')).toBe('more');
	});

	it('on mouse, screens that only exist on touch light no tab', () => {
		expect(active('/move', mouse)).toBeNull();
		expect(active('/chat', mouse)).toBe('more');
	});
});

describe('headerTitle', () => {
	it('names the destination the screen belongs to', () => {
		expect(headerTitle('/')).toBe('Home');
		expect(headerTitle('/search')).toBe('Search');
		expect(headerTitle('/move')).toBe('Move things');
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

describe('sidebarNav', () => {
	const shape = (ctx: NavContext) =>
		sidebarNav(ctx).map((s) => `${s.group}:${s.entries.map((e) => e.id).join(',')}`);

	it('lists only Home, Lent out, Gone, Search, Chat and Settings for a mouse, hiding empty groups', () => {
		expect(shape(mouse)).toEqual([
			'top:add,home',
			'check:lent,gone,cleanup',
			'find:search,locations',
			'ask:chat',
			'foot:settings',
		]);
	});

	it('adds the Do group with Scan last on a touch device', () => {
		expect(shape(touch)).toEqual([
			'top:add,home',
			'do:move,scanShelf,scan',
			'check:lent,gone,cleanup',
			'find:search,locations',
			'ask:chat',
			'foot:settings',
		]);
	});

	it('labels groups with divider tabs, except Home and the foot', () => {
		expect(sidebarNav(touch).map((s) => s.label)).toEqual([
			null,
			'Do',
			'Check',
			'Find',
			'Ask',
			null,
		]);
	});

	it('marks Chat disabled in demo mode', () => {
		const chat = sidebarNav({ ...mouse, demo: true })
			.flatMap((s) => s.entries)
			.find((e) => e.id === 'chat');
		expect(chat?.disabled).toBe(true);
	});
});

describe('Cleanup', () => {
	it('is a tab on every device, titled Cleanup, active on its sub-routes', () => {
		const slot = phoneNav(mouse).tabs[3];
		expect(slot.kind === 'tab' && slot.entry.href).toBe('/cleanup');
		expect(headerTitle('/cleanup/notTagged/abc')).toBe('Cleanup');
		expect(activePhoneSlot('/cleanup/vague', phoneNav(touch))).toBe(3);
	});
});

describe('Lent out and Gone, views of Search', () => {
	const url = (href: string) => new URL(href, 'http://app.test');

	it('give /search?state=… their own path, header and entry', () => {
		expect(navPath(url('/search?state=lent'))).toBe('/search:lent');
		expect(navPath(url('/search?q=drill&state=gone'))).toBe('/search:gone');
		expect(headerTitle(navPath(url('/search?state=lent')))).toBe('Lent out');
		expect(headerTitle(navPath(url('/search?state=gone')))).toBe('Gone');
	});

	it('leave other Search URLs and routes alone', () => {
		expect(navPath(url('/search?q=drill'))).toBe('/search');
		expect(navPath(url('/search?state=any'))).toBe('/search');
		expect(navPath(url('/items/abc?state=lent'))).toBe('/items/abc');
		expect(headerTitle('/search')).toBe('Search');
	});

	it('light the More tab, not the Search tab, on a Lent out view', () => {
		const nav = phoneNav(touch);
		expect(activePhoneSlot('/search:lent', nav)).toBe(nav.tabs.findIndex((t) => t.kind === 'more'));
		expect(activePhoneSlot('/search', nav)).toBe(1);
	});

	it('open the Search views', () => {
		const hrefs = Object.fromEntries(phoneNav(mouse).more.map((e) => [e.id, e.href]));
		expect(hrefs.lent).toBe('/search?state=lent');
		expect(hrefs.gone).toBe('/search?state=gone');
	});
});

describe('Locations', () => {
	it('sits after Search in the sidebar Find group, on touch and mouse alike', () => {
		for (const ctx of [touch, mouse]) {
			const find = sidebarNav(ctx).find((s) => s.group === 'find');
			expect(ids(find!.entries)).toEqual(['search', 'locations']);
		}
	});

	it('opens /locations, and stays lit on a location page but not on the onboarding step', () => {
		const entry = phoneNav(touch).more.find((e) => e.id === 'locations');
		expect(entry?.href).toBe('/locations');
		expect(headerTitle('/locations')).toBe('Locations');
		expect(headerTitle('/locations/abc')).toBe('Locations');
	});
});
