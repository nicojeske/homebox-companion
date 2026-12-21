import { describe, expect, it } from 'vitest';
import type { NavContext } from '$lib/navigation/config';
import { guideWords, homeShortcuts } from './home';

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
