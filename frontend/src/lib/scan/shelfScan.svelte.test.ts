import { describe, expect, it, vi } from 'vitest';
import { ShelfScan } from './shelfScan.svelte';

const code = { kind: 'location', locationId: 'l1' } as const;

describe('ShelfScan', () => {
	it('gives a code to the current step handler', async () => {
		const scan = new ShelfScan();
		const handler = vi.fn().mockReturnValue(true);
		scan.set('location', handler);
		expect(await scan.handle('location', code, 'raw')).toBe(true);
		expect(handler).toHaveBeenCalledWith(code, 'raw');
	});

	it('a step without a handler gets the warning', async () => {
		const scan = new ShelfScan();
		expect(await scan.handle('capture', code, 'raw')).toEqual({ notForTask: null });
		expect(await scan.handle(null, code, 'raw')).toEqual({ notForTask: null });
	});

	it('unregistering removes only its own handler', async () => {
		const scan = new ShelfScan();
		const first = scan.set('location', () => true);
		const second = scan.set('location', () => false);
		first();
		expect(await scan.handle('location', code, 'r')).toBe(false);
		second();
		expect(await scan.handle('location', code, 'r')).toEqual({ notForTask: null });
	});
});
