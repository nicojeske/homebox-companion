import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock('$lib/stores/ui.svelte', () => ({ showToast: mocks.toast }));

import { cameraResult, tellScan } from './cameraResult.svelte';

const LOOKING = { tone: 'wait', text: 'Looking up 4006381333931…' } as const;
const FOUND = { tone: 'ok', text: 'Bosch drill found' } as const;
const TAG = { tone: 'ok', text: 'Tag 000-107 set' } as const;

beforeEach(() => {
	mocks.toast.mockReset();
	cameraResult.close();
	cameraResult.open();
});

describe('cameraResult', () => {
	it('a later answer replaces the result it belongs to', () => {
		const update = cameraResult.show(LOOKING);
		expect(cameraResult.current).toMatchObject(LOOKING);
		update?.(FOUND);
		expect(cameraResult.current).toMatchObject(FOUND);
	});

	it('a later answer never replaces the result of a newer scan', () => {
		const update = cameraResult.show(LOOKING);
		cameraResult.start(TAG);
		update?.(FOUND);
		expect(cameraResult.current).toMatchObject(TAG);
	});

	it('only a new read is a new card; what the task says about it stays on the same one', () => {
		cameraResult.start(LOOKING);
		const card = cameraResult.current?.read;
		cameraResult.show(LOOKING)?.(FOUND);
		expect(cameraResult.current?.read).toBe(card);
		cameraResult.start(LOOKING);
		expect(cameraResult.current?.read).not.toBe(card);
	});

	it('shows nothing while the camera is closed, nor what an earlier camera was waiting for', () => {
		const update = cameraResult.show(LOOKING);
		cameraResult.close();
		expect(cameraResult.show(TAG)).toBeNull();
		cameraResult.open();
		update?.(FOUND);
		expect(cameraResult.current).toBeNull();
	});
});

describe('tellScan', () => {
	it('says it on the card instead of a toast while the camera shows results', () => {
		tellScan('Already on tile 4', 'warning');
		expect(cameraResult.current).toMatchObject({ tone: 'fail', text: 'Already on tile 4' });
		expect(mocks.toast).not.toHaveBeenCalled();
	});

	it('is a toast without the camera', () => {
		cameraResult.close();
		tellScan('Already on tile 4', 'warning');
		expect(mocks.toast).toHaveBeenCalledWith('Already on tile 4', 'warning');
	});
});
