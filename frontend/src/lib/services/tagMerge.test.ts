import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '$lib/api/client';

const mocks = vi.hoisted(() => ({
	mergeTags: vi.fn(),
	remove: vi.fn(),
	rename: vi.fn(),
	refresh: vi.fn(),
}));
vi.mock('$lib/api/items', () => ({ items: { mergeTags: mocks.mergeTags } }));
vi.mock('$lib/api/tags', () => ({
	tags: { remove: mocks.remove, rename: mocks.rename, items: vi.fn() },
}));
vi.mock('./tagWrite', () => ({ refreshAfterTagWrite: mocks.refresh }));

import { buildPlan } from '$lib/cleanup/merge/plan';
import { tags } from '$lib/api/tags';
import { tagMergeJob } from './tagMerge';

const item = (id: string) => ({ id, name: `Item ${id}` });
const plan = (finalName = 'Cables') =>
	buildPlan(
		[
			{ id: 'cabels', name: 'Cabels' },
			{ id: 'cables', name: 'Cables' },
			{ id: 'kabel', name: 'Kabel' },
		],
		'cables',
		finalName,
		{ cabels: [item('1'), item('2')] }
	);

beforeEach(() => {
	vi.clearAllMocks();
	mocks.mergeTags.mockResolvedValue({});
	mocks.remove.mockResolvedValue({ removedFrom: 0 });
	mocks.rename.mockResolvedValue({});
});

describe('tagMergeJob', () => {
	it('rescans the items that carry a merged Tag now (Retry failed retags new carriers)', async () => {
		vi.mocked(tags.items).mockImplementation(async (id: string) => ({
			items: id === 'cabels' ? [item('1'), item('7')] : id === 'kabel' ? [item('8')] : [],
		}));

		expect(await tagMergeJob(plan()).rescan?.()).toEqual([item('1'), item('7'), item('8')]);
	});

	it('names the merge and lists the items that move', () => {
		const job = tagMergeJob(plan());

		expect(job.name).toBe('Merge into Cables');
		expect(job.title).toBe('Merging into Cables');
		expect(job.doneText).toBe('Merged into Cables');
		expect(job.rows.map((r) => r.id)).toEqual(['1', '2']);
	});

	it('writes one item with the survivor added and the merged Tags removed', async () => {
		const outcome = await tagMergeJob(plan()).perform('1');

		expect(mocks.mergeTags).toHaveBeenCalledWith('1', 'cables', ['cabels', 'kabel']);
		expect(outcome).toEqual({ kind: 'done' });
	});

	it('a 409 means the item was moved already: skipped, not failed', async () => {
		mocks.mergeTags.mockRejectedValue(new ApiError(409, 'has none of those tags'));

		expect(await tagMergeJob(plan()).perform('1')).toEqual({
			kind: 'noop',
			label: 'Already moved',
		});
	});

	it('any other refusal is a failure with its reason', async () => {
		mocks.mergeTags.mockRejectedValue(new ApiError(500, 'Homebox is down'));

		expect(await tagMergeJob(plan()).perform('1')).toEqual({
			kind: 'failed',
			reason: 'Homebox is down',
		});
	});

	it('deletes each merged Tag only when unused, then renames the survivor last', async () => {
		const calls: string[] = [];
		mocks.remove.mockImplementation(async (id: string) => void calls.push(`remove ${id}`));
		mocks.rename.mockImplementation(
			async (id: string, name: string) => void calls.push(`rename ${id} ${name}`)
		);

		await tagMergeJob(plan('Cable box')).finish();

		expect(calls).toEqual(['remove cabels', 'remove kabel', 'rename cables Cable box']);
		expect(mocks.remove).toHaveBeenCalledWith('cabels', { onlyIfUnused: true });
		expect(mocks.refresh).toHaveBeenCalled();
	});

	it('does not rename when the final name is the survivor name', async () => {
		await tagMergeJob(plan()).finish();

		expect(mocks.rename).not.toHaveBeenCalled();
	});

	it('a Tag that is gone already is fine; a Tag still in use stops the finish', async () => {
		mocks.remove.mockRejectedValueOnce(new ApiError(404, 'Tag not found'));
		await tagMergeJob(plan()).finish();
		expect(mocks.remove).toHaveBeenCalledTimes(2);

		mocks.remove.mockReset();
		mocks.rename.mockClear();
		mocks.remove.mockRejectedValueOnce(new ApiError(409, 'The Tag is on 1 item'));
		await expect(tagMergeJob(plan('Cable box')).finish()).rejects.toThrow('The Tag is on 1 item');
		expect(mocks.rename).not.toHaveBeenCalled();
		expect(mocks.refresh).toHaveBeenCalled();
	});
});
