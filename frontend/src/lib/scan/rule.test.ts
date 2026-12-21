import { describe, expect, it } from 'vitest';
import type { EntityHolder } from '$lib/api/entities';
import type { BarcodeMatch } from '$lib/api/barcode';
import { decideScan, scanSucceeded } from './rule';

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

describe('decideScan: asset IDs', () => {
	it('opens the item page when one item holds the asset ID', () => {
		expect(
			decideScan({ kind: 'asset', raw: 'a1281', assetId: '001-281', holders: [drill] })
		).toEqual({
			open: 'item',
			itemId: 'item-drill',
		});
	});

	it('opens an archived item too', () => {
		const archived = holder({ archived: true });
		expect(
			decideScan({ kind: 'asset', raw: 'a1281', assetId: '001-281', holders: [archived] })
		).toEqual({ open: 'item', itemId: 'item-drill' });
	});

	it('opens the location stand-in when one location holds the asset ID', () => {
		expect(
			decideScan({ kind: 'asset', raw: 'a1281', assetId: '001-281', holders: [shelf] })
		).toEqual({
			open: 'location',
			locationId: 'loc-shelf',
			name: 'Top shelf',
		});
	});

	it('searches the raw text when nothing holds the asset ID', () => {
		expect(decideScan({ kind: 'asset', raw: 'a1312', assetId: '001-312', holders: [] })).toEqual({
			open: 'search',
			query: 'a1312',
		});
	});

	it('searches the raw text when two or more hold the asset ID', () => {
		expect(
			decideScan({ kind: 'asset', raw: '001-281', assetId: '001-281', holders: [drill, shelf] })
		).toEqual({ open: 'search', query: '001-281' });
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
