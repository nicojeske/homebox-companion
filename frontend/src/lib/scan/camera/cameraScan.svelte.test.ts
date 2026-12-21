import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ touch: true, submit: vi.fn(() => Promise.resolve()) }));

vi.mock('$lib/stores/device.svelte', () => ({
	device: {
		get isTouch() {
			return mocks.touch;
		},
	},
}));
vi.mock('$lib/scan/scanRouter.svelte', () => ({ scanRouter: { submit: mocks.submit } }));

import { cameraScan } from './cameraScan.svelte';

describe('cameraScan', () => {
	beforeEach(() => {
		mocks.touch = true;
		mocks.submit.mockClear();
		cameraScan.close();
	});

	it('opens in single mode by default', () => {
		cameraScan.open();
		expect(cameraScan.mode).toBe('single');
	});

	it('single: one code closes the camera and goes to the router', () => {
		cameraScan.open();
		cameraScan.read('a1281');
		expect(cameraScan.mode).toBeNull();
		expect(mocks.submit).toHaveBeenCalledWith('a1281');
	});

	it('continuous: every code goes to the router and the camera stays open', () => {
		cameraScan.open('continuous');
		cameraScan.read('a1281');
		cameraScan.read('4006381333931');
		expect(cameraScan.mode).toBe('continuous');
		expect(mocks.submit.mock.calls).toEqual([['a1281'], ['4006381333931']]);
	});

	it('a code arriving after close is dropped', () => {
		cameraScan.open();
		cameraScan.close();
		cameraScan.read('a1281');
		expect(mocks.submit).not.toHaveBeenCalled();
	});

	it('does not open on a mouse device', () => {
		mocks.touch = false;
		cameraScan.open();
		expect(cameraScan.mode).toBeNull();
	});
});
