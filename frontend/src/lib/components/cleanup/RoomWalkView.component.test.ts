import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import type { ProblemRow } from '$lib/api/cleanup';

const { goto } = vi.hoisted(() => ({ goto: vi.fn() }));
vi.mock('$app/navigation', () => ({ goto, pushState: vi.fn() }));
vi.mock('$app/state', () => ({ page: { state: {}, url: new URL('http://localhost/cleanup') } }));
vi.mock('$lib/components/item-page/ItemView.svelte', async () => ({
	default: (await import('./ItemViewStub.svelte')).default,
}));

import { scanRouter } from '$lib/scan/scanRouter.svelte';
import { RoomWalk } from '$lib/workflows/roomWalk.svelte';
import RoomWalkView from './RoomWalkView.svelte';

const row: ProblemRow = {
	kind: 'not_tagged',
	itemId: 'pan',
	name: 'Pan',
	imageId: null,
	assetId: '',
	path: ['Kitchen'],
	room: { id: 'k', name: 'Kitchen' },
	reason: null,
	reasonKind: null,
	sharedWith: 0,
};

function make() {
	return new RoomWalk({
		classify: vi.fn(
			async () => ({ kind: 'item', itemId: 'pan', name: 'Pan', roomId: 'k' }) as const
		),
		roomName: async () => 'Kitchen',
		rows: async (problem) => (problem === 'not_tagged' ? [row] : []),
		problems: async () => [],
		item: async () => ({ assetId: null, roomId: 'k' }),
		checkAssetId: async () => ({ ok: true, message: '' }),
		tag: vi.fn(async () => undefined),
		move: vi.fn(async () => undefined),
		target: async () => ({ name: 'Shelf', catchAll: null }),
		toast: vi.fn(),
	});
}

describe('RoomWalkView', () => {
	it('registers the walk as the scan task, with Done to Cleanup', async () => {
		const { unmount } = render(RoomWalkView, { walk: make(), roomId: 'k' });
		await screen.findByText('Pan');
		const task = scanRouter.activeTask;
		expect(task?.label).toBe('Walking Kitchen');
		expect(task?.handles).toEqual(
			expect.arrayContaining(['asset', 'location', 'entity', 'barcode'])
		);
		task?.done?.();
		expect(goto).toHaveBeenCalledWith(expect.stringContaining('/cleanup'));
		unmount();
		expect(scanRouter.activeTask).toBeUndefined();
	});

	it('shows Nothing to fix for a picked item with no open problem', async () => {
		render(RoomWalkView, { walk: make(), roomId: 'k' });
		await fireEvent.click(await screen.findByText('Pan'));
		await waitFor(() => expect(screen.getByTestId('walk-clear')).toBeTruthy());
	});
});
