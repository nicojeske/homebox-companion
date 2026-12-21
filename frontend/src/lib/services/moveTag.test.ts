import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	moveAssetId: vi.fn(),
	restoreAssetIdMove: vi.fn(),
	showToast: vi.fn(),
}));
vi.mock('$lib/api/items', () => ({
	items: { moveAssetId: mocks.moveAssetId, restoreAssetIdMove: mocks.restoreAssetIdMove },
}));
vi.mock('$lib/stores/ui.svelte', () => ({ showToast: mocks.showToast }));

import { moveTag } from './moveTag';

const move = {
	assetId: '001-044',
	previousAssetId: 1_000_005,
	holder: { id: 'loc-1', name: 'Garage', isLocation: true },
};

beforeEach(() => {
	Object.values(mocks).forEach((m) => m.mockReset());
});

describe('moveTag', () => {
	it('moves, toasts the old holder, and Undo restores both and hands back the old field value', async () => {
		mocks.moveAssetId.mockResolvedValue(move);
		mocks.restoreAssetIdMove.mockResolvedValue({ message: 'ok' });
		const onUndone = vi.fn();

		await moveTag('001-044', 'item-1', onUndone);

		expect(mocks.moveAssetId).toHaveBeenCalledWith('001-044', 'item-1');
		const [message, type, , options] = mocks.showToast.mock.calls[0];
		expect(message).toBe('Moved 001-044 from Garage');
		expect(type).toBe('success');
		expect(options.action.label).toBe('Undo');

		await options.action.run();
		expect(mocks.restoreAssetIdMove).toHaveBeenCalledWith(move, 'item-1');
		expect(onUndone).toHaveBeenCalledWith('1000-005');
		expect(mocks.showToast).toHaveBeenLastCalledWith('Undone: 001-044 is back on Garage', 'info');
	});

	it('empties the field on Undo when the item had no asset ID (or does not exist yet)', async () => {
		mocks.moveAssetId.mockResolvedValue({ ...move, previousAssetId: 0 });
		mocks.restoreAssetIdMove.mockResolvedValue({ message: 'ok' });
		const onUndone = vi.fn();
		await moveTag('001-044', undefined, onUndone);
		await mocks.showToast.mock.calls[0][3].action.run();
		expect(mocks.restoreAssetIdMove).toHaveBeenCalledWith(expect.anything(), undefined);
		expect(onUndone).toHaveBeenCalledWith(null);
	});

	it('says why an Undo did not work, and leaves the field alone', async () => {
		mocks.moveAssetId.mockResolvedValue(move);
		mocks.restoreAssetIdMove.mockRejectedValue(new Error('changed since'));
		const onUndone = vi.fn();
		await moveTag('001-044', 'item-1', onUndone);
		await mocks.showToast.mock.calls[0][3].action.run();
		expect(onUndone).not.toHaveBeenCalled();
		expect(mocks.showToast).toHaveBeenLastCalledWith('Could not undo: changed since', 'error');
	});

	it('lets a failed move throw and toasts nothing', async () => {
		mocks.moveAssetId.mockRejectedValue(new Error('refused'));
		await expect(moveTag('001-044', 'item-1')).rejects.toThrow('refused');
		expect(mocks.showToast).not.toHaveBeenCalled();
	});
});
