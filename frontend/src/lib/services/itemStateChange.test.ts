import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	undoState: vi.fn(),
	showToast: vi.fn(),
	refreshCounts: vi.fn(),
	refreshCleanup: vi.fn(),
	revalidate: vi.fn(),
}));
vi.mock('$lib/search/searchState.svelte', () => ({
	searchState: { revalidate: mocks.revalidate },
}));
vi.mock('$lib/search/counts.svelte', () => ({ searchCounts: { refresh: mocks.refreshCounts } }));
vi.mock('$lib/cleanup/counts.svelte', () => ({
	cleanupCounts: { refresh: mocks.refreshCleanup },
}));
vi.mock('$lib/api/items', () => ({ items: { undoState: mocks.undoState } }));
vi.mock('$lib/stores/ui.svelte', () => ({ showToast: mocks.showToast }));

import { changeItemState, refreshAfterItemWrite } from './itemStateChange';
import { itemWriteSignal } from './itemWriteSignal.svelte';

const RESULT = {
	message: 'Returned',
	undo: {
		before: { fields: { 'Lent to': 'Jonas' }, entity: {} },
		after: { fields: { 'Lent to': null }, entity: {} },
	},
	state: { status: 'home' as const, loan: null },
};

beforeEach(() => {
	Object.values(mocks).forEach((m) => m.mockReset());
});

describe('changeItemState', () => {
	it('makes the change, then toasts its words with an Undo that writes the snapshot back', async () => {
		const change = vi.fn().mockResolvedValue(RESULT);
		const changed = vi.fn();
		mocks.undoState.mockResolvedValue({ ...RESULT, message: 'Undone' });
		mocks.showToast.mockReturnValue(7);

		expect(await changeItemState('item-1', change, changed)).toEqual({
			result: RESULT,
			toastId: 7,
		});

		expect(change).toHaveBeenCalledWith('item-1');
		const [message, type, , options] = mocks.showToast.mock.calls[0];
		expect([message, type, options.action.label]).toEqual(['Returned', 'success', 'Undo']);
		expect(changed).not.toHaveBeenCalled();

		await options.action.run();
		expect(mocks.undoState).toHaveBeenCalledWith('item-1', RESULT.undo);
		expect(changed).toHaveBeenCalledOnce();
		expect(mocks.showToast).toHaveBeenLastCalledWith('Undone: Returned', 'info');
	});

	it('says why an Undo did not work, and changes nothing', async () => {
		const changed = vi.fn();
		mocks.undoState.mockRejectedValue(new Error('The item has changed since; nothing was undone'));
		await changeItemState('item-1', () => Promise.resolve(RESULT), changed);

		await mocks.showToast.mock.calls[0][3].action.run();

		expect(changed).not.toHaveBeenCalled();
		expect(mocks.showToast).toHaveBeenLastCalledWith(
			'Could not undo: The item has changed since; nothing was undone',
			'error'
		);
	});

	it('lets a failed change throw and toasts nothing', async () => {
		await expect(
			changeItemState('item-1', () => Promise.reject(new Error('not lent out')), vi.fn())
		).rejects.toThrow('not lent out');
		expect(mocks.showToast).not.toHaveBeenCalled();
	});

	it('refreshes the Lent out and Gone counts after a change and after an Undo', async () => {
		mocks.undoState.mockResolvedValue({ ...RESULT, message: 'Undone' });
		await changeItemState('item-1', () => Promise.resolve(RESULT), vi.fn());
		expect(mocks.refreshCounts).toHaveBeenCalledTimes(1);

		await mocks.showToast.mock.calls[0][3].action.run();
		expect(mocks.refreshCounts).toHaveBeenCalledTimes(2);
	});

	it('leaves the counts alone when the change is refused', async () => {
		await expect(
			changeItemState('item-1', () => Promise.reject(new Error('no')), vi.fn())
		).rejects.toThrow();
		expect(mocks.refreshCounts).not.toHaveBeenCalled();
	});
});

describe('refreshAfterItemWrite', () => {
	it('re-reads the counts, the Cleanup total and reruns an open Search', () => {
		refreshAfterItemWrite();
		expect(mocks.refreshCounts).toHaveBeenCalledOnce();
		expect(mocks.refreshCleanup).toHaveBeenCalledOnce();
		expect(mocks.revalidate).toHaveBeenCalledOnce();
	});

	it('is what a state change calls, on the write and on Undo', async () => {
		const change = vi.fn().mockResolvedValue(RESULT);
		mocks.undoState.mockResolvedValue(RESULT);
		await changeItemState('item-1', change, vi.fn());
		expect(mocks.revalidate).toHaveBeenCalledTimes(1);
		await mocks.showToast.mock.calls[0][3].action.run();
		expect(mocks.revalidate).toHaveBeenCalledTimes(2);
	});
});

describe('refreshAfterItemWrite', () => {
	it('tells open item views to read their item again', () => {
		const before = itemWriteSignal.version;
		refreshAfterItemWrite();
		expect(itemWriteSignal.version).toBe(before + 1);
	});
});
