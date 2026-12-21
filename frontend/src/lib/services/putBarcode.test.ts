import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ put: vi.fn(), restore: vi.fn(), showToast: vi.fn() }));
vi.mock('$lib/api/itemBarcode', () => ({
	itemBarcode: { put: mocks.put, restore: mocks.restore },
}));
vi.mock('$lib/stores/ui.svelte', () => ({ showToast: mocks.showToast }));

import { barcodeOf, putBarcode } from './putBarcode';

beforeEach(() => Object.values(mocks).forEach((m) => m.mockReset()));

describe('putBarcode', () => {
	it('writes the code, then toasts with an Undo that restores the previous value', async () => {
		const write = { code: '4006381333931', previousCode: null };
		mocks.put.mockResolvedValue(write);
		mocks.restore.mockResolvedValue({ message: 'ok' });

		await putBarcode('item-1', '4006381333931', { replace: true });

		expect(mocks.put).toHaveBeenCalledWith('item-1', '4006381333931', { replace: true });
		const [message, type, , options] = mocks.showToast.mock.calls[0];
		expect(message).toBe('4006381333931 is on this item');
		expect(type).toBe('success');
		await options.action.run();
		expect(mocks.restore).toHaveBeenCalledWith('item-1', write);
		expect(mocks.showToast).toHaveBeenLastCalledWith(
			'Undone: 4006381333931 is off this item',
			'info'
		);
	});

	it('does not toast when the write is refused', async () => {
		mocks.put.mockRejectedValue(new Error('refused'));
		await expect(putBarcode('item-1', '4006381333931')).rejects.toThrow('refused');
		expect(mocks.showToast).not.toHaveBeenCalled();
	});

	it('says why an Undo did not work', async () => {
		mocks.put.mockResolvedValue({ code: '4006381333931', previousCode: '4260998877664' });
		mocks.restore.mockRejectedValue(new Error('changed since'));
		await putBarcode('item-1', '4006381333931');
		await mocks.showToast.mock.calls[0][3].action.run();
		expect(mocks.showToast).toHaveBeenLastCalledWith('Could not undo: changed since', 'error');
	});
});

describe('barcodeOf', () => {
	it('reads the Barcode field, null when absent or empty', () => {
		expect(barcodeOf([{ name: 'Barcode', textValue: ' 123 ' }])).toBe('123');
		expect(barcodeOf([{ name: 'Colour', textValue: 'x' }])).toBeNull();
		expect(barcodeOf([{ name: 'Barcode', textValue: '' }])).toBeNull();
	});
});
