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

	it('says nothing has an asset ID that goes to search', () => {
		expect(openRowText(asset([]), { open: 'search', query: 'a1281' })).toBe(
			'Open 001-281 · nothing has it'
		);
	});

	it('defaults for decisions it does not know yet', () => {
		const later = { open: 'tag', assetId: '001-281' } as unknown as ScanDecision;
		expect(openRowText(asset([holder({}), holder({ id: 'b' })]), later)).toBe(
			'Open 001-281 · 2 things'
		);
		expect(openRowText(asset([]), later)).toBe('Open 001-281 · spare tag');
	});
});
