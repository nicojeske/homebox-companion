import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '$lib/api/client';

const mocks = vi.hoisted(() => ({
	relocate: vi.fn(),
	overview: vi.fn(),
	update: vi.fn(),
	remove: vi.fn(),
	refreshLocations: vi.fn(),
	refreshItems: vi.fn(),
}));
vi.mock('$lib/api/items', () => ({ items: { relocate: mocks.relocate } }));
vi.mock('$lib/api/locations', () => ({
	locations: { overview: mocks.overview, update: mocks.update, remove: mocks.remove },
}));
vi.mock('./locationWrite', () => ({ refreshAfterLocationWrite: mocks.refreshLocations }));
vi.mock('./itemStateChange', () => ({ refreshAfterItemWrite: mocks.refreshItems }));

import { buildPlan } from '$lib/cleanup/merge/plan';
import { locationMergeJob } from './locationMerge';

const entry = (id: string, parentId: string | null) => ({ id, name: id, parentId });
const item = (id: string) => ({ id, name: `Item ${id}` });
const plan = (finalName = 'Shelf') =>
	buildPlan(
		[
			{ id: 'shelf-b', name: 'Shelf B' },
			{ id: 'shelf', name: 'Shelf' },
			{ id: 'shelf-c', name: 'Shelf C' },
		],
		'shelf',
		finalName,
		{ 'shelf-b': [item('1'), item('2')], 'shelf-c': [item('3')] }
	);

beforeEach(() => {
	vi.clearAllMocks();
	mocks.relocate.mockResolvedValue({});
	mocks.update.mockResolvedValue({});
	mocks.remove.mockResolvedValue(undefined);
	mocks.overview.mockResolvedValue({
		locations: [
			entry('room', null),
			entry('shelf', 'room'),
			entry('shelf-b', 'room'),
			entry('shelf-c', 'room'),
			entry('box-1', 'shelf-b'),
			entry('box-2', 'shelf-c'),
			entry('other', 'room'),
		],
	});
});

describe('locationMergeJob', () => {
	it('names the merge and lists the items that move', () => {
		const job = locationMergeJob(plan());

		expect(job.name).toBe('Merge into Shelf');
		expect(job.rows.map((r) => r.id)).toEqual(['1', '2', '3']);
	});

	it('moves one item into the survivor keeping its state', async () => {
		const outcome = await locationMergeJob(plan()).perform('1');

		expect(mocks.relocate).toHaveBeenCalledWith('1', 'shelf');
		expect(outcome).toEqual({ kind: 'done' });
	});

	it('a 409 means it is in the survivor already: skipped; anything else fails', async () => {
		mocks.relocate.mockRejectedValueOnce(new ApiError(409, 'already in Shelf'));
		expect(await locationMergeJob(plan()).perform('1')).toEqual({
			kind: 'noop',
			label: 'Already moved',
		});

		mocks.relocate.mockRejectedValueOnce(new ApiError(500, 'Homebox is down'));
		expect(await locationMergeJob(plan()).perform('1')).toEqual({
			kind: 'failed',
			reason: 'Homebox is down',
		});
	});

	it('re-parents sub-locations, renames the survivor, then deletes the merged ones last', async () => {
		const calls: string[] = [];
		mocks.update.mockImplementation(
			async (id: string, body: object) => void calls.push(`update ${id} ${JSON.stringify(body)}`)
		);
		mocks.remove.mockImplementation(async (id: string) => void calls.push(`remove ${id}`));

		await locationMergeJob(plan('Big shelf')).finish();

		expect(calls).toEqual([
			'update box-1 {"parent_id":"shelf"}',
			'update box-2 {"parent_id":"shelf"}',
			'update shelf {"name":"Big shelf"}',
			'remove shelf-b',
			'remove shelf-c',
		]);
		expect(mocks.refreshLocations).toHaveBeenCalled();
		expect(mocks.refreshItems).toHaveBeenCalled();
	});

	it('does not rename when the final name is the survivor name', async () => {
		await locationMergeJob(plan()).finish();

		expect(mocks.update).toHaveBeenCalledTimes(2);
		expect(mocks.update).not.toHaveBeenCalledWith('shelf', expect.anything());
	});

	it('a location that is gone already is fine; one that still has contents stops the finish', async () => {
		mocks.remove.mockRejectedValueOnce(new ApiError(404, 'Location not found'));
		await locationMergeJob(plan()).finish();
		expect(mocks.remove).toHaveBeenCalledTimes(2);

		mocks.remove.mockReset();
		mocks.remove.mockRejectedValueOnce(new ApiError(409, 'It still has 1 item'));
		await expect(locationMergeJob(plan()).finish()).rejects.toThrow('It still has 1 item');
		expect(mocks.remove).toHaveBeenCalledTimes(1);
		expect(mocks.refreshLocations).toHaveBeenCalled();
	});

	it('stops before any delete when a sub-location could not be re-parented', async () => {
		mocks.update.mockRejectedValueOnce(new ApiError(500, 'boom'));

		await expect(locationMergeJob(plan()).finish()).rejects.toThrow('boom');
		expect(mocks.remove).not.toHaveBeenCalled();
	});
});
