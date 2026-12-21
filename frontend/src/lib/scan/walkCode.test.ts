import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { EntityHolder } from '$lib/api/entities';
import { classifyWalkCode } from './walkCode';

const get = vi.fn();
const holdersOf = vi.fn();
const nextTag = vi.fn();
const lookups = { get, holdersOf, nextTag };

const holder = (id: string, name: string, isLocation: boolean, room = 'k'): EntityHolder => ({
	id,
	name,
	isLocation,
	archived: false,
	assetId: null,
	thumbnailId: null,
	path: room ? [{ id: room, name: 'Kitchen' }] : [],
});

describe('classifyWalkCode', () => {
	beforeEach(() => {
		get.mockReset();
		holdersOf.mockReset();
		nextTag.mockReset();
	});

	it('takes a location tag as a location', async () => {
		expect(await classifyWalkCode({ kind: 'location', locationId: 'l1' }, lookups, '')).toEqual({
			kind: 'location',
			locationId: 'l1',
		});
	});

	it("takes an item's asset ID as that item with its Room", async () => {
		holdersOf.mockResolvedValue({ assetId: '000-007', holders: [holder('i1', 'Pan', false)] });
		expect(await classifyWalkCode({ kind: 'asset', assetId: '000-007' }, lookups, '')).toEqual({
			kind: 'item',
			itemId: 'i1',
			name: 'Pan',
			roomId: 'k',
			assetId: '000-007',
		});
	});

	it('gives a Room of null when the holder has no path', async () => {
		get.mockResolvedValue(holder('i1', 'Pan', false, ''));
		expect(
			await classifyWalkCode({ kind: 'entity', entityId: 'i1', raw: 'x' }, lookups, 'x')
		).toEqual({
			kind: 'item',
			itemId: 'i1',
			name: 'Pan',
			roomId: null,
		});
	});

	it('takes a location asset ID and a location label as locations', async () => {
		holdersOf.mockResolvedValue({ assetId: '000-002', holders: [holder('l9', 'Shelf', true)] });
		expect(await classifyWalkCode({ kind: 'asset', assetId: '000-002' }, lookups, '')).toEqual({
			kind: 'location',
			locationId: 'l9',
		});
		get.mockResolvedValue(holder('l8', 'Shelf', true));
		expect(
			await classifyWalkCode({ kind: 'entity', entityId: 'l8', raw: 'x' }, lookups, 'x')
		).toEqual({
			kind: 'location',
			locationId: 'l8',
		});
	});

	it('reads an unheld asset ID below the Next tag number as a spare', async () => {
		holdersOf.mockResolvedValue({ assetId: '000-003', holders: [] });
		nextTag.mockResolvedValue(10);
		expect(await classifyWalkCode({ kind: 'asset', assetId: '000-003' }, lookups, '')).toEqual({
			kind: 'spare',
			assetId: '000-003',
		});
	});

	it('turns every other code down with the walk wording', async () => {
		const barcode = await classifyWalkCode(
			{ kind: 'barcode', gtin: '0088', format: 'ean13', raw: '0088' },
			lookups,
			'0088'
		);
		expect(barcode).toEqual({
			notForTask: "That's a product barcode (0088): not used while walking a room",
		});
		expect(await classifyWalkCode({ kind: 'unknown', raw: 'zzz' }, lookups, 'zzz')).toEqual({
			notForTask: '"zzz" is not a code this app knows: not used while walking a room',
		});
		holdersOf.mockResolvedValue({ assetId: '000-003', holders: [] });
		nextTag.mockResolvedValue(null);
		expect(await classifyWalkCode({ kind: 'asset', assetId: '000-003' }, lookups, '')).toEqual({
			notForTask: "That's an asset tag (000-003): not used while walking a room",
		});
	});
});
