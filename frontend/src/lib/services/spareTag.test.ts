import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ update: vi.fn(), refresh: vi.fn() }));
vi.mock('$lib/api/items', () => ({ items: { update: mocks.update } }));
vi.mock('./itemStateChange', () => ({ refreshAfterItemWrite: mocks.refresh }));

import { tagWithSpare } from './spareTag';

beforeEach(() => {
	mocks.update.mockReset().mockResolvedValue({});
	mocks.refresh.mockReset();
});

describe('tagWithSpare', () => {
	it('writes the spare number as the item Asset ID, then refreshes counts', async () => {
		await tagWithSpare('i1', '001-281');
		expect(mocks.update).toHaveBeenCalledWith('i1', { assetId: '001-281' });
		expect(mocks.refresh).toHaveBeenCalledOnce();
	});

	it('lets a refusal through and refreshes nothing', async () => {
		mocks.update.mockRejectedValue(new Error('held'));
		await expect(tagWithSpare('i1', '001-281')).rejects.toThrow('held');
		expect(mocks.refresh).not.toHaveBeenCalled();
	});
});
