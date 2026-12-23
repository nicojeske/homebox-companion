import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	touch: true,
	inTask: false,
	openCamera: undefined as undefined | (() => void),
	submit: vi.fn(() => Promise.resolve()),
}));

vi.mock('$lib/stores/device.svelte', () => ({
	device: {
		get isTouch() {
			return mocks.touch;
		},
	},
}));
vi.mock('$lib/scan/scanRouter.svelte', () => ({
	scanRouter: {
		submit: mocks.submit,
		get activeTask() {
			return mocks.inTask ? { label: 'Moving', openCamera: mocks.openCamera } : undefined;
		},
	},
}));

import { cameraResult } from './cameraResult.svelte';
import { cameraScan } from './cameraScan.svelte';

describe('cameraScan', () => {
	beforeEach(() => {
		mocks.touch = true;
		mocks.inTask = false;
		mocks.openCamera = undefined;
		mocks.submit.mockClear();
		cameraScan.close();
	});

	it('opens in single mode by default', () => {
		cameraScan.open();
		expect(cameraScan.mode).toBe('single');
	});

	it('opens in continuous mode by default inside a task', () => {
		mocks.inTask = true;
		cameraScan.open();
		expect(cameraScan.mode).toBe('continuous');
	});

	it('a task that has its own camera opens it instead of the full-screen camera', () => {
		mocks.inTask = true;
		mocks.openCamera = vi.fn();
		cameraScan.open();
		expect(mocks.openCamera).toHaveBeenCalledOnce();
		expect(cameraScan.mode).toBeNull();
	});

	it('an asked-for mode wins over the task', () => {
		mocks.inTask = true;
		cameraScan.open('single');
		expect(cameraScan.mode).toBe('single');
	});

	it('a continuous camera closes when the task holding the scans ends', () => {
		cameraScan.open('continuous');
		cameraScan.taskEnded();
		expect(cameraScan.mode).toBeNull();
	});

	it('a single camera stays open when a task ends', () => {
		cameraScan.open('single');
		cameraScan.taskEnded();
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

	it('only a continuous camera shows results, until it closes', () => {
		const result = { tone: 'ok', text: 'Tag 000-107 set' } as const;
		cameraScan.open('single');
		expect(cameraResult.show(result)).toBeNull();
		cameraScan.open('continuous');
		expect(cameraResult.show(result)).not.toBeNull();
		cameraScan.close();
		expect(cameraResult.current).toBeNull();
		expect(cameraResult.show(result)).toBeNull();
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
