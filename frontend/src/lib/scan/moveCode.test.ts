import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '$lib/api/client';
import type { EntityHolder } from '$lib/api/entities';
import { classifyMoveCode } from './moveCode';

const get = vi.fn();
const holdersOf = vi.fn();
const nextTag = vi.fn();
const lookups = { get, holdersOf, nextTag };

function holder(
	id: string,
	name: string,
	isLocation: boolean,
	thumbnailId: string | null = null
): EntityHolder {
	return { id, name, isLocation, archived: false, assetId: '000-003', thumbnailId, path: [] };
}

describe('classifyMoveCode', () => {
	beforeEach(() => {
		get.mockReset();
		holdersOf.mockReset();
		nextTag.mockReset();
	});

	it('takes a location tag as a location', async () => {
		expect(await classifyMoveCode({ kind: 'location', locationId: 'l1' }, lookups)).toEqual({
			kind: 'location',
			locationId: 'l1',
		});
	});

	it('takes an asset ID held by one item as that item, with its name and photo', async () => {
		holdersOf.mockResolvedValue({
			assetId: '000-007',
			holders: [holder('i1', 'Drill', false, 'ph1')],
		});
		expect(await classifyMoveCode({ kind: 'asset', assetId: '000-007' }, lookups)).toEqual({
			kind: 'item',
			itemId: 'i1',
			name: 'Drill',
			photoId: 'ph1',
		});
	});

	it("takes a location's own asset ID as a location", async () => {
		holdersOf.mockResolvedValue({ assetId: '000-002', holders: [holder('l9', 'Garage', true)] });
		expect(await classifyMoveCode({ kind: 'asset', assetId: '000-002' }, lookups)).toEqual({
			kind: 'location',
			locationId: 'l9',
		});
	});

	it('names a spare asset tag in its own words', async () => {
		holdersOf.mockResolvedValue({ assetId: '001-312', holders: [] });
		nextTag.mockResolvedValue(2000);
		expect(await classifyMoveCode({ kind: 'asset', assetId: '001-312' }, lookups)).toEqual({
			notForTask: "That's a spare asset tag (001-312): not used while moving",
		});
	});

	it('leaves other empty or shared asset IDs to the router warning', async () => {
		holdersOf.mockResolvedValueOnce({ assetId: '001-500', holders: [] });
		nextTag.mockResolvedValue(400);
		expect(await classifyMoveCode({ kind: 'asset', assetId: '001-500' }, lookups)).toEqual({
			notForTask: null,
		});
		holdersOf.mockResolvedValueOnce({
			assetId: '000-007',
			holders: [holder('a', 'A', false), holder('b', 'B', false)],
		});
		expect(await classifyMoveCode({ kind: 'asset', assetId: '000-007' }, lookups)).toEqual({
			notForTask: null,
		});
	});

	it('looks an entity label up: item or location, or says it is missing', async () => {
		get.mockResolvedValueOnce(holder('e1', 'Drill', false));
		expect(await classifyMoveCode({ kind: 'entity', entityId: 'e1', raw: 'x' }, lookups)).toEqual({
			kind: 'item',
			itemId: 'e1',
			name: 'Drill',
			photoId: null,
		});
		get.mockResolvedValueOnce(holder('e2', 'Shelf', true));
		expect(await classifyMoveCode({ kind: 'entity', entityId: 'e2', raw: 'x' }, lookups)).toEqual({
			kind: 'location',
			locationId: 'e2',
		});
		get.mockRejectedValueOnce(new ApiError(404, 'nope'));
		expect(await classifyMoveCode({ kind: 'entity', entityId: 'e3', raw: 'x' }, lookups)).toEqual({
			notForTask: 'No item or location has the ID e3',
		});
	});
});
