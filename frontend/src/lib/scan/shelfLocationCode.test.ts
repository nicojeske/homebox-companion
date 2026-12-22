import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { EntityHolder } from '$lib/api/entities';
import { classifyLocationStepCode } from './shelfLocationCode';

const get = vi.fn();
const holdersOf = vi.fn();
const lookups = { get, holdersOf };

const holder = (id: string, name: string, isLocation: boolean): EntityHolder => ({
	id,
	name,
	isLocation,
	archived: false,
	assetId: '001-044',
	thumbnailId: null,
	path: [],
});

beforeEach(() => {
	get.mockReset();
	holdersOf.mockReset();
});

describe('classifyLocationStepCode', () => {
	it('a location code picks the location', async () => {
		expect(await classifyLocationStepCode({ kind: 'location', locationId: 'l1' }, lookups)).toEqual(
			{
				locationId: 'l1',
			}
		);
	});

	it('an entity label of a location picks it, of an item is turned down', async () => {
		get.mockResolvedValueOnce(holder('e1', 'Shelf', true));
		expect(
			await classifyLocationStepCode({ kind: 'entity', entityId: 'e1', raw: 'x' }, lookups)
		).toEqual({ locationId: 'e1' });
		get.mockResolvedValueOnce(holder('e2', 'Drill', false));
		expect(
			await classifyLocationStepCode({ kind: 'entity', entityId: 'e2', raw: 'x' }, lookups)
		).toEqual({ notForTask: 'Drill is an item, not a location' });
	});

	it('an asset ID held by one location picks it', async () => {
		holdersOf.mockResolvedValueOnce({
			assetId: '001-044',
			holders: [holder('l9', 'Garage', true)],
		});
		expect(await classifyLocationStepCode({ kind: 'asset', assetId: '001-044' }, lookups)).toEqual({
			locationId: 'l9',
		});
	});

	it('an asset ID held by an item is a plain toast with the holder named (no Open)', async () => {
		holdersOf.mockResolvedValueOnce({
			assetId: '001-044',
			holders: [holder('i1', 'Drill', false)],
		});
		expect(await classifyLocationStepCode({ kind: 'asset', assetId: '001-044' }, lookups)).toEqual({
			toast: '001-044 is on Drill. Pick a location first',
		});
	});

	it('refused tags are worded as Scanning everywhere words them', async () => {
		holdersOf.mockResolvedValue({ assetId: '999-001', holders: [] });
		expect(await classifyLocationStepCode({ kind: 'asset', assetId: '999-001' }, lookups)).toEqual({
			toast: '999-001 is an automatic asset ID on nothing',
		});
		holdersOf.mockResolvedValue({ assetId: '001-290', holders: [] });
		expect(
			await classifyLocationStepCode(
				{ kind: 'asset', assetId: '001-290' },
				{ ...lookups, nextTag: async () => 100 }
			)
		).toEqual({ toast: 'No tag 001-290 has been printed' });
	});

	it('a spare asset tag gets a toast', async () => {
		holdersOf.mockResolvedValueOnce({ assetId: '001-050', holders: [] });
		expect(await classifyLocationStepCode({ kind: 'asset', assetId: '001-050' }, lookups)).toEqual({
			toast: 'Pick a location first: asset tags go on items in Capture and Review',
		});
	});

	it('a product barcode gets a toast', async () => {
		expect(
			await classifyLocationStepCode(
				{ kind: 'barcode', gtin: '0088381640187', format: 'ean13', raw: '0088381640187' },
				lookups
			)
		).toEqual({
			toast: 'Pick a location first: product barcodes go on items in Capture and Review',
		});
	});
});
