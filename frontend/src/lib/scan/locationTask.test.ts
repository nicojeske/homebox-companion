import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '$lib/api/client';
import type { EntityHolder } from '$lib/api/entities';
import { locationFromCode } from './locationTask';

const get = vi.fn();
const holdersOf = vi.fn();
const lookups = { get, holdersOf };

function holder(id: string, name: string, isLocation: boolean): EntityHolder {
	return { id, name, isLocation, archived: false, assetId: '000-003', thumbnailId: null, path: [] };
}

describe('locationFromCode', () => {
	beforeEach(() => {
		get.mockReset();
		holdersOf.mockReset();
	});

	it('takes a location tag as it is, without a lookup', async () => {
		expect(await locationFromCode({ kind: 'location', locationId: 'loc-1' }, lookups)).toEqual({
			locationId: 'loc-1',
		});
		expect(get).not.toHaveBeenCalled();
	});

	it('looks an entity label up and takes it when it is a location', async () => {
		get.mockResolvedValueOnce(holder('e1', 'Shelf', true));

		expect(await locationFromCode({ kind: 'entity', entityId: 'e1', raw: 'x' }, lookups)).toEqual({
			locationId: 'e1',
		});
	});

	it('turns down a label that names an item or nothing, in words', async () => {
		get.mockResolvedValueOnce(holder('e2', 'Drill', false));
		expect(await locationFromCode({ kind: 'entity', entityId: 'e2', raw: 'x' }, lookups)).toEqual({
			notForTask: 'Drill is an item, not a location',
		});

		get.mockRejectedValueOnce(new ApiError(404, 'gone'));
		expect(await locationFromCode({ kind: 'entity', entityId: 'e3', raw: 'x' }, lookups)).toEqual({
			notForTask: 'No item or location has the ID e3',
		});
	});

	it("takes a location's own asset ID tag, as the scan rule does", async () => {
		holdersOf.mockResolvedValueOnce({
			assetId: '000-003',
			holders: [holder('d2', 'Drawer 2', true)],
		});

		expect(await locationFromCode({ kind: 'asset', assetId: '000-003' }, lookups)).toEqual({
			locationId: 'd2',
		});
		expect(holdersOf).toHaveBeenCalledWith('000-003');
	});

	it('turns down an asset ID an item holds, or that nobody or several hold', async () => {
		holdersOf.mockResolvedValueOnce({ assetId: '000-007', holders: [holder('i', 'Saw', false)] });
		expect(await locationFromCode({ kind: 'asset', assetId: '000-007' }, lookups)).toEqual({
			notForTask: null,
		});

		holdersOf.mockResolvedValueOnce({ assetId: '000-050', holders: [] });
		expect(await locationFromCode({ kind: 'asset', assetId: '000-050' }, lookups)).toEqual({
			notForTask: null,
		});

		holdersOf.mockResolvedValueOnce({
			assetId: '000-003',
			holders: [holder('d2', 'Drawer 2', true), holder('d3', 'Drawer 3', true)],
		});
		expect(await locationFromCode({ kind: 'asset', assetId: '000-003' }, lookups)).toEqual({
			notForTask: null,
		});
	});
});
