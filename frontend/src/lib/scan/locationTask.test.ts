import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '$lib/api/client';
import { locationFromCode } from './locationTask';

const get = vi.fn();

describe('locationFromCode', () => {
	it('takes a location tag as it is, without a lookup', async () => {
		expect(await locationFromCode({ kind: 'location', locationId: 'loc-1' }, get)).toEqual({
			locationId: 'loc-1',
		});
		expect(get).not.toHaveBeenCalled();
	});

	it('looks an entity label up and takes it when it is a location', async () => {
		get.mockResolvedValueOnce({ id: 'e1', name: 'Shelf', isLocation: true });

		expect(await locationFromCode({ kind: 'entity', entityId: 'e1', raw: 'x' }, get)).toEqual({
			locationId: 'e1',
		});
	});

	it('warns when the label names an item or nothing', async () => {
		get.mockResolvedValueOnce({ id: 'e2', name: 'Drill', isLocation: false });
		expect(await locationFromCode({ kind: 'entity', entityId: 'e2', raw: 'x' }, get)).toEqual({
			warning: 'Drill is an item, not a location',
		});

		get.mockRejectedValueOnce(new ApiError(404, 'gone'));
		expect(await locationFromCode({ kind: 'entity', entityId: 'e3', raw: 'x' }, get)).toEqual({
			warning: 'No item or location has the ID e3',
		});
	});
});
