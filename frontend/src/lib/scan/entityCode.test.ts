import { describe, expect, it, vi } from 'vitest';
import type { EntityHolder } from '$lib/api/entities';
import { ApiError } from '$lib/api/client';
import { resolveEntityCode } from './entityCode';

const entity = (isLocation: boolean): EntityHolder => ({
	id: 'e1',
	name: isLocation ? 'Garage' : 'Drill',
	isLocation,
	archived: false,
	assetId: null,
	thumbnailId: null,
	path: [],
});

describe('resolveEntityCode (an /item/{uuid} label in a task)', () => {
	it('a location entity is a location code', async () => {
		const get = vi.fn().mockResolvedValue(entity(true));
		expect(await resolveEntityCode('e1', get)).toEqual({
			kind: 'location',
			locationId: 'e1',
			name: 'Garage',
		});
	});

	it('an item entity is an item', async () => {
		const get = vi.fn().mockResolvedValue(entity(false));
		expect(await resolveEntityCode('e1', get)).toEqual({
			kind: 'item',
			itemId: 'e1',
			name: 'Drill',
		});
	});

	it('an unknown UUID is nothing', async () => {
		const get = vi.fn().mockRejectedValue(new ApiError(404, 'No item or location with that ID'));
		expect(await resolveEntityCode('e1', get)).toEqual({ kind: 'missing' });
	});

	it('other failures are thrown (the router shows a scan error)', async () => {
		const get = vi.fn().mockRejectedValue(new Error('Homebox is down'));
		await expect(resolveEntityCode('e1', get)).rejects.toThrow('Homebox is down');
	});
});
