import { describe, expect, it } from 'vitest';
import type { EntityHolder } from '$lib/api/entities';
import { openRowText } from './describe';
import type { ScanDecision, ScanLookup } from './rule';

function holder(overrides: Partial<EntityHolder>): EntityHolder {
	return {
		id: 'item-drill',
		name: 'Drill',
		isLocation: false,
		archived: false,
		assetId: '001-281',
		thumbnailId: null,
		path: [],
		...overrides,
	};
}

const asset = (holders: EntityHolder[]): ScanLookup => ({
	kind: 'asset',
	raw: 'a1281',
	assetId: '001-281',
	holders,
	nextTag: 10,
});

describe('openRowText', () => {
	it('names the item an asset ID opens', () => {
		const lookup = asset([holder({})]);
		expect(openRowText(lookup, { open: 'item', itemId: 'item-drill' })).toBe(
			'Open 001-281 · Drill'
		);
	});

	it('marks a location', () => {
		const lookup = asset([holder({ id: 'loc', name: 'Kitchen', isLocation: true })]);
		expect(openRowText(lookup, { open: 'location', locationId: 'loc', name: 'Kitchen' })).toBe(
			'Open 001-281 · Kitchen (location)'
		);
	});

	it('says product barcode for the barcode page and names a single match', () => {
		const lookup: ScanLookup = {
			kind: 'barcode',
			raw: '4006381333931',
			gtin: '4006381333931',
			matches: [
				{
					id: 'pen',
					name: 'Pen',
					assetId: null,
					thumbnailId: null,
					archived: false,
					path: [],
				},
			],
		};
		expect(openRowText(lookup, { open: 'barcode', code: '4006381333931' })).toBe(
			'Open 4006381333931 · product barcode'
		);
		expect(openRowText(lookup, { open: 'item', itemId: 'pen' })).toBe('Open 4006381333931 · Pen');
	});

	it('words the asset IDs nothing holds', () => {
		const none = (assetId: string): ScanLookup => ({
			kind: 'asset',
			raw: assetId,
			assetId,
			holders: [],
			nextTag: 10,
		});
		const search = (q: string): ScanDecision => ({ open: 'search', query: q });
		expect(openRowText(none('000-000'), search('000-000'))).toBe('Open 000-000 · nothing has it');
		expect(openRowText(none('999-001'), search('999-001'))).toBe(
			'Open 999-001 · automatic ID, nothing has it'
		);
		expect(openRowText(none('000-050'), search('000-050'))).toBe('Open 000-050 · not printed');
		expect(openRowText(none('000-003'), { open: 'tag', assetId: '000-003' })).toBe(
			'Open 000-003 · spare asset tag'
		);
	});

	it('counts the holders of a shared asset ID', () => {
		const lookup = asset([holder({}), holder({ id: 'b' })]);
		expect(openRowText(lookup, { open: 'tag', assetId: '001-281' })).toBe(
			'Open 001-281 · 2 things'
		);
	});
});
