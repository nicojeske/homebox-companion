import { describe, expect, it } from 'vitest';
import type { EntityHolder } from '$lib/api/entities';
import type { BarcodeMatch } from '$lib/api/barcode';
import { classifyEmptyAssetId, decideScan, scanSucceeded } from './rule';

function holder(overrides: Partial<EntityHolder>): EntityHolder {
	return {
		id: 'item-drill',
		name: 'Cordless Drill',
		isLocation: false,
		archived: false,
		assetId: '001-281',
		thumbnailId: null,
		path: [],
		...overrides,
	};
}

function match(overrides: Partial<BarcodeMatch>): BarcodeMatch {
	return {
		id: 'item-pen',
		name: 'Pen',
		assetId: null,
		thumbnailId: null,
		archived: false,
		path: [],
		...overrides,
	};
}

const drill = holder({});
const shelf = holder({ id: 'loc-shelf', name: 'Top shelf', isLocation: true });

function asset(
	assetId: string,
	holders: EntityHolder[],
	nextTag: number | null = null,
	raw = assetId
) {
	return decideScan({ kind: 'asset', raw, assetId, holders, nextTag });
}

describe('decideScan: asset IDs', () => {
	it('opens the item page when one item holds the asset ID', () => {
		expect(asset('001-281', [drill], null, 'a1281')).toEqual({
			open: 'item',
			itemId: 'item-drill',
		});
	});

	it('opens an archived item too', () => {
		expect(asset('001-281', [holder({ archived: true })])).toEqual({
			open: 'item',
			itemId: 'item-drill',
		});
	});

	it('opens the location stand-in when one location holds the asset ID', () => {
		expect(asset('001-281', [shelf])).toEqual({
			open: 'location',
			locationId: 'loc-shelf',
			name: 'Top shelf',
		});
	});

	it('opens the shared form of the asset ID page when two or more hold it', () => {
		expect(asset('001-281', [drill, shelf], null, 'a1281')).toEqual({
			open: 'tag',
			assetId: '001-281',
		});
		expect(asset('001-044', [drill, drill, shelf])).toEqual({ open: 'tag', assetId: '001-044' });
	});

	it('opens the spare asset tag page for a printed number on nothing', () => {
		expect(asset('001-312', [], 1_500, 'a1312')).toEqual({ open: 'tag', assetId: '001-312' });
		expect(asset('000-001', [], 2)).toEqual({ open: 'tag', assetId: '000-001' });
	});

	it('warns about an automatic asset ID on nothing, then searches', () => {
		expect(asset('999-123', [], 1_500, 'a999123')).toEqual({
			open: 'search',
			query: 'a999123',
			warning: '999-123 is an automatic asset ID on nothing',
		});
		// Also while the Next tag number is unset.
		expect(asset('999-000', [], null)).toMatchObject({
			warning: '999-000 is an automatic asset ID on nothing',
		});
	});

	it('warns that a number at or above the Next tag number was never printed, then searches', () => {
		expect(asset('500-000', [], 1_500)).toEqual({
			open: 'search',
			query: '500-000',
			warning: 'No tag 500-000 has been printed',
		});
		expect(asset('001-500', [], 1_500)).toMatchObject({
			warning: 'No tag 001-500 has been printed',
		});
	});

	it('skips the not-printed warning while the Next tag number is unset', () => {
		expect(asset('500-000', [], null)).toEqual({ open: 'search', query: '500-000' });
	});

	it('only searches 000-000, which is no tag number', () => {
		expect(asset('000-000', [], 1_500)).toEqual({ open: 'search', query: '000-000' });
	});
});

describe('classifyEmptyAssetId', () => {
	it('draws the line at the Next tag number and at 999-000', () => {
		expect(classifyEmptyAssetId('001-499', 1_500)).toBe('spare');
		expect(classifyEmptyAssetId('001-500', 1_500)).toBe('unprinted');
		expect(classifyEmptyAssetId('998-999', 999_000 - 1)).toBe('unprinted');
		expect(classifyEmptyAssetId('999-000', 1_500)).toBe('automatic');
	});
});

describe('decideScan: location and entity URLs', () => {
	const uuid = '0b9f5c1e-1234-4000-8000-00000000abcd';

	it('opens the item page for an entity that is an item', () => {
		expect(
			decideScan({ kind: 'entity', raw: `https://hb/item/${uuid}`, entityId: uuid, entity: drill })
		).toEqual({ open: 'item', itemId: 'item-drill' });
	});

	it('opens the location stand-in for an entity that is a location', () => {
		expect(
			decideScan({
				kind: 'entity',
				raw: `https://hb/location/${uuid}`,
				entityId: uuid,
				entity: shelf,
			})
		).toEqual({ open: 'location', locationId: 'loc-shelf', name: 'Top shelf' });
	});

	it('warns, then searches the raw text, for an unknown UUID', () => {
		expect(
			decideScan({ kind: 'entity', raw: `https://hb/item/${uuid}`, entityId: uuid, entity: null })
		).toEqual({
			open: 'search',
			query: `https://hb/item/${uuid}`,
			warning: `No item or location has the ID ${uuid}`,
		});
	});
});

describe('decideScan: everything else', () => {
	it('opens the item page when one item carries the product barcode', () => {
		expect(
			decideScan({
				kind: 'barcode',
				raw: '088381640187',
				gtin: '0088381640187',
				matches: [match({ id: 'item-pen', archived: true })],
			})
		).toEqual({ open: 'item', itemId: 'item-pen' });
	});

	it('opens the barcode page when no item or several carry the product barcode', () => {
		const base = { kind: 'barcode', raw: '088381640187', gtin: '0088381640187' } as const;
		expect(decideScan({ ...base, matches: [] })).toEqual({
			open: 'barcode',
			code: '0088381640187',
		});
		expect(decideScan({ ...base, matches: [match({ id: 'a' }), match({ id: 'b' })] })).toEqual({
			open: 'barcode',
			code: '0088381640187',
		});
	});

	it('searches the raw text for unknown text', () => {
		expect(decideScan({ kind: 'unknown', raw: 'hello shelf' })).toEqual({
			open: 'search',
			query: 'hello shelf',
		});
	});
});

describe('scanSucceeded', () => {
	it('counts opening an item or a location as success', () => {
		expect(scanSucceeded({ open: 'item', itemId: 'x' })).toBe(true);
		expect(scanSucceeded({ open: 'location', locationId: 'x', name: 'Shelf' })).toBe(true);
	});

	it('counts falling back to Search as failure', () => {
		expect(scanSucceeded({ open: 'search', query: 'hello' })).toBe(false);
	});
});
