import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	putAssetId: vi.fn(),
	restoreAssetId: vi.fn(),
	showToast: vi.fn(),
}));
vi.mock('$lib/api/items', () => ({
	items: { putAssetId: mocks.putAssetId, restoreAssetId: mocks.restoreAssetId },
}));
vi.mock('$lib/stores/ui.svelte', () => ({ showToast: mocks.showToast }));

import { tagItem } from './tagItem';

beforeEach(() => {
	Object.values(mocks).forEach((m) => m.mockReset());
});

describe('tagItem', () => {
	it('writes the number, then toasts with an Undo that restores the previous one', async () => {
		const write = { assetId: '001-312', previousAssetId: 1_000_005 };
		mocks.putAssetId.mockResolvedValue(write);
		mocks.restoreAssetId.mockResolvedValue({ message: 'ok' });

		await tagItem('item-1', '001-312');

		expect(mocks.putAssetId).toHaveBeenCalledWith('item-1', '001-312');
		const [message, type, , options] = mocks.showToast.mock.calls[0];
		expect(message).toBe('001-312 is on this item');
		expect(type).toBe('success');
		expect(options.action.label).toBe('Undo');

		await options.action.run();
		expect(mocks.restoreAssetId).toHaveBeenCalledWith('item-1', write);
		expect(mocks.showToast).toHaveBeenLastCalledWith('Undone: 001-312 is off this item', 'info');
	});

	it('says why an Undo did not work', async () => {
		mocks.putAssetId.mockResolvedValue({ assetId: '001-312', previousAssetId: 44 });
		mocks.restoreAssetId.mockRejectedValue(new Error('Asset ID 000-044 is already on item Saw'));
		await tagItem('item-1', '001-312');
		await mocks.showToast.mock.calls[0][3].action.run();
		expect(mocks.showToast).toHaveBeenLastCalledWith(
			'Could not undo: Asset ID 000-044 is already on item Saw',
			'error'
		);
	});

	it('lets a failed write throw and toasts nothing', async () => {
		mocks.putAssetId.mockRejectedValue(new Error('refused'));
		await expect(tagItem('item-1', '001-312')).rejects.toThrow('refused');
		expect(mocks.showToast).not.toHaveBeenCalled();
	});
});
