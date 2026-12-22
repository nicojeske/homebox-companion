import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ create: vi.fn(), refreshCleanup: vi.fn() }));
vi.mock('$lib/api/tags', () => ({ tags: { create: mocks.create } }));
vi.mock('$lib/cleanup/counts.svelte', () => ({
	cleanupCounts: { refresh: mocks.refreshCleanup },
}));

import { tagStore } from '$lib/stores/tags.svelte';
import { createTag } from './tagCreate';

beforeEach(() => {
	tagStore.clear();
	mocks.create.mockReset().mockResolvedValue({ id: 'n1', name: 'Drills' });
	mocks.refreshCleanup.mockReset().mockResolvedValue(undefined);
});

describe('createTag', () => {
	it('makes the Tag, puts it in the tag store and re-reads the Cleanup total', async () => {
		expect(await createTag('Drills')).toEqual({ id: 'n1', name: 'Drills' });
		expect(mocks.create).toHaveBeenCalledWith({ name: 'Drills' });
		expect(tagStore.tags).toContainEqual({ id: 'n1', name: 'Drills' });
		expect(mocks.refreshCleanup).toHaveBeenCalled();
	});

	it('re-reads nothing when Homebox refuses the Tag', async () => {
		mocks.create.mockRejectedValueOnce(new Error('422'));
		await expect(createTag('Drills')).rejects.toThrow('422');
		expect(mocks.refreshCleanup).not.toHaveBeenCalled();
	});
});
