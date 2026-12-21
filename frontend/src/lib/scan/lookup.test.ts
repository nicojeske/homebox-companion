import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('$lib/api/entities', () => ({
	entities: { holdersOf: vi.fn(), get: vi.fn() },
}));

vi.mock('$lib/api/printer', () => ({ printer: { get: vi.fn() } }));

vi.mock('$lib/api/barcode', () => ({ barcode: { items: vi.fn() } }));

import { barcode } from '$lib/api/barcode';
import { ApiError } from '$lib/api/client';
import { printer } from '$lib/api/printer';
import { entities, type EntityHolder } from '$lib/api/entities';
import { lookupScan } from './lookup';

const shelf: EntityHolder = {
	id: 'loc-shelf',
	name: 'Top shelf',
	isLocation: true,
	archived: false,
	assetId: null,
	thumbnailId: null,
	path: [],
};

beforeEach(() => vi.clearAllMocks());

describe('lookupScan', () => {
	it('asks for every holder of an asset ID', async () => {
		vi.mocked(entities.holdersOf).mockResolvedValue({ assetId: '001-281', holders: [shelf] });

		await expect(lookupScan({ kind: 'asset', assetId: '001-281' }, 'a1281')).resolves.toEqual({
			kind: 'asset',
			raw: 'a1281',
			assetId: '001-281',
			holders: [shelf],
			nextTag: null,
		});
		expect(entities.holdersOf).toHaveBeenCalledWith('001-281');
		// Someone holds it: the Next tag number is not needed.
		expect(printer.get).not.toHaveBeenCalled();
	});

	it('reads the Next tag number for an asset ID nobody holds', async () => {
		vi.mocked(entities.holdersOf).mockResolvedValue({ assetId: '001-312', holders: [] });
		vi.mocked(printer.get).mockResolvedValue({ next_tag_number: 1500 } as never);

		await expect(lookupScan({ kind: 'asset', assetId: '001-312' }, 'a1312')).resolves.toEqual({
			kind: 'asset',
			raw: 'a1312',
			assetId: '001-312',
			holders: [],
			nextTag: 1500,
		});
	});

	it('treats unreadable printer settings as an unset Next tag number', async () => {
		vi.mocked(entities.holdersOf).mockResolvedValue({ assetId: '001-312', holders: [] });
		vi.mocked(printer.get).mockRejectedValue(new ApiError(502, 'down'));

		const lookup = await lookupScan({ kind: 'asset', assetId: '001-312' }, 'a1312');
		expect(lookup).toMatchObject({ kind: 'asset', nextTag: null });
	});

	it('looks a location URL up as an entity', async () => {
		vi.mocked(entities.get).mockResolvedValue(shelf);

		await expect(
			lookupScan({ kind: 'location', locationId: 'loc-shelf' }, 'https://hb/location/loc-shelf')
		).resolves.toEqual({
			kind: 'entity',
			raw: 'https://hb/location/loc-shelf',
			entityId: 'loc-shelf',
			entity: shelf,
		});
	});

	it('gives null for an entity Homebox does not have', async () => {
		vi.mocked(entities.get).mockRejectedValue(
			new ApiError(404, 'No item or location with that ID')
		);

		const lookup = await lookupScan(
			{ kind: 'entity', entityId: 'nope', raw: 'https://hb/item/nope' },
			'https://hb/item/nope'
		);

		expect(lookup).toEqual({
			kind: 'entity',
			raw: 'https://hb/item/nope',
			entityId: 'nope',
			entity: null,
		});
	});

	it('lets other errors through', async () => {
		vi.mocked(entities.get).mockRejectedValue(new ApiError(502, 'Homebox API error'));

		await expect(
			lookupScan({ kind: 'entity', entityId: 'x', raw: 'https://hb/item/x' }, 'https://hb/item/x')
		).rejects.toThrow();
	});

	it('asks for the items carrying a product barcode', async () => {
		const pen = {
			id: 'item-pen',
			name: 'Pen',
			assetId: null,
			thumbnailId: null,
			archived: false,
			path: [],
		};
		vi.mocked(barcode.items).mockResolvedValue({ code: '0088381640187', items: [pen] });

		await expect(
			lookupScan(
				{ kind: 'barcode', gtin: '0088381640187', format: 'upca', raw: '088381640187' },
				'088381640187'
			)
		).resolves.toEqual({
			kind: 'barcode',
			raw: '088381640187',
			gtin: '0088381640187',
			matches: [pen],
		});
		expect(barcode.items).toHaveBeenCalledWith('0088381640187');
	});

	it('needs no call for unknown text', async () => {
		await expect(lookupScan({ kind: 'unknown', raw: 'hello' }, 'hello')).resolves.toEqual({
			kind: 'unknown',
			raw: 'hello',
		});
		expect(entities.get).not.toHaveBeenCalled();
		expect(entities.holdersOf).not.toHaveBeenCalled();
		expect(barcode.items).not.toHaveBeenCalled();
	});
});
