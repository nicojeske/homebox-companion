import { describe, expect, it } from 'vitest';
import type { NavContext } from '$lib/navigation/config';
import type { RecentItem } from '$lib/types';
import { guideWords, homeShortcuts, recentEntry } from './home';

const ctx = (deviceKind: 'touch' | 'mouse', printing = false): NavContext => ({
	deviceKind,
	demo: false,
	scanShelfHref: '/location',
	printing,
});

describe('homeShortcuts', () => {
	it('holds Move things and Scan a shelf on touch', () => {
		const rows = homeShortcuts(ctx('touch'));
		expect(rows.map((r) => [r.id, r.label, r.href])).toEqual([
			['move', 'Move things', '/relocate'],
			['scanShelf', 'Scan a shelf', '/location'],
		]);
	});

	it('follows the scan flow destination for Scan a shelf', () => {
		const rows = homeShortcuts({ ...ctx('touch'), scanShelfHref: '/capture' });
		expect(rows[1].href).toBe('/capture');
	});

	it('is empty on a mouse device that cannot print, so the row is hidden', () => {
		expect(homeShortcuts(ctx('mouse'))).toEqual([]);
	});

	it('adds Print tags where the browser can print, on touch and mouse alike', () => {
		expect(homeShortcuts(ctx('touch', true)).map((r) => r.id)).toEqual([
			'move',
			'scanShelf',
			'printTags',
		]);
		expect(homeShortcuts(ctx('mouse', true)).map((r) => [r.id, r.href])).toEqual([
			['printTags', '/print-tags'],
		]);
	});
});

const item = (over: Partial<RecentItem> = {}): RecentItem => ({
	id: 'abc',
	name: 'Cable box',
	assetId: '000-042',
	thumbnailId: 'thumb1',
	path: [
		{ id: 'r', name: 'Garage' },
		{ id: 's', name: 'Shelf 2' },
	],
	...over,
});

describe('recentEntry', () => {
	it('maps name, path, call number and the item page link', () => {
		expect(recentEntry(item())).toEqual({
			id: 'abc',
			name: 'Cable box',
			sub: 'Garage › Shelf 2',
			callNumber: '000-042',
			href: '/items/abc',
			thumbnailId: 'thumb1',
		});
	});

	it('copes with no location, call number or photo', () => {
		const e = recentEntry(item({ path: [], assetId: null, thumbnailId: null }));
		expect(e.sub).toBe('');
		expect(e.callNumber).toBeNull();
		expect(e.thumbnailId).toBeNull();
	});
});

describe('guideWords', () => {
	it('is first and last entry', () => {
		expect(guideWords([{ name: 'Cable box' }, { name: 'Drill' }, { name: 'Wrench' }])).toBe(
			'Cable box — Wrench'
		);
	});
	it('is the single name for one entry and undefined for none', () => {
		expect(guideWords([{ name: 'Drill' }])).toBe('Drill');
		expect(guideWords([])).toBeUndefined();
	});
});
