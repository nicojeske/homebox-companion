import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ get: vi.fn(), addTag: vi.fn(), removeTag: vi.fn() }));
vi.mock('$lib/api/items', () => ({ items: mocks }));

import { ApiError } from '$lib/api/client';
import { changeTagOnItem } from './tagWriter';

const recent = vi.hoisted(() => ({ recordRecentTags: vi.fn() }));
vi.mock('$lib/utils/recentTags', () => recent);

const HOME = { status: 'home', loan: null } as const;
const snapshot = { before: { fields: {}, entity: {} }, after: { fields: {}, entity: {} } };
const answer = { message: 'Tag added', undo: snapshot, state: HOME };
const kitchen = { id: 't2', name: 'Kitchen' };

function itemHas(...ids: string[]) {
	mocks.get.mockResolvedValue({
		id: 'item-1',
		name: 'Drill',
		thumbnailId: 'thumb-1',
		tags: ids.map((id) => ({ id, name: id })),
	});
}

describe('changeTagOnItem', () => {
	beforeEach(() => {
		for (const m of Object.values(mocks)) m.mockReset();
		mocks.addTag.mockResolvedValue(answer);
		mocks.removeTag.mockResolvedValue(answer);
	});

	it('adds the Tag where it is missing and returns the snapshot', async () => {
		itemHas('t1');
		expect(await changeTagOnItem('item-1', 'add', kitchen)).toEqual({
			kind: 'done',
			label: 'tagged Kitchen',
			highlight: false,
			snapshot,
			state: HOME,
			name: 'Drill',
			photoId: 'thumb-1',
		});
		expect(mocks.addTag).toHaveBeenCalledWith('item-1', 't2');
	});

	it('counts an added Tag as recent, a removed or refused one not', async () => {
		recent.recordRecentTags.mockClear();
		itemHas('t2');
		await changeTagOnItem('item-1', 'remove', kitchen);
		itemHas('t1');
		mocks.addTag.mockRejectedValueOnce(new Error('boom'));
		await changeTagOnItem('item-1', 'add', kitchen);
		expect(recent.recordRecentTags).not.toHaveBeenCalled();

		await changeTagOnItem('item-1', 'add', kitchen);
		expect(recent.recordRecentTags).toHaveBeenCalledWith([kitchen]);
	});

	it('skips a carrier of the Tag without calling the service', async () => {
		itemHas('t2');
		expect(await changeTagOnItem('item-1', 'add', kitchen)).toEqual({
			kind: 'noop',
			label: 'already tagged Kitchen',
			name: 'Drill',
			photoId: 'thumb-1',
		});
		expect(mocks.addTag).not.toHaveBeenCalled();
	});

	it('removes the Tag where it is carried', async () => {
		itemHas('t1', 't2');
		const outcome = await changeTagOnItem('item-1', 'remove', kitchen);
		expect(outcome).toMatchObject({ kind: 'done', label: 'Kitchen removed' });
		expect(mocks.removeTag).toHaveBeenCalledWith('item-1', 't2');
	});

	it('skips an item without the Tag on Remove', async () => {
		itemHas('t1');
		expect(await changeTagOnItem('item-1', 'remove', kitchen)).toMatchObject({
			kind: 'noop',
			label: 'no Kitchen tag',
		});
		expect(mocks.removeTag).not.toHaveBeenCalled();
	});

	it('counts a 409 (changed since the read) as a skip, other errors as failed', async () => {
		itemHas('t1');
		mocks.addTag.mockRejectedValueOnce(new ApiError(409, 'has that tag already'));
		expect(await changeTagOnItem('item-1', 'add', kitchen)).toMatchObject({ kind: 'noop' });
		mocks.addTag.mockRejectedValueOnce(new Error('boom'));
		expect(await changeTagOnItem('item-1', 'add', kitchen)).toEqual({
			kind: 'failed',
			reason: 'boom',
		});
		mocks.get.mockRejectedValueOnce(new Error('gone'));
		expect(await changeTagOnItem('item-1', 'add', kitchen)).toEqual({
			kind: 'failed',
			reason: 'gone',
		});
	});
});
