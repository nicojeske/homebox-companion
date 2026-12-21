import { tick } from 'svelte';
import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import type { ProblemRow } from '$lib/api/cleanup';

const { goto } = vi.hoisted(() => ({ goto: vi.fn() }));
vi.mock('$app/navigation', () => ({ goto, pushState: vi.fn() }));
vi.mock('$app/state', () => ({ page: { state: {}, url: new URL('http://localhost/cleanup') } }));
vi.mock('$lib/components/item-page/ItemView.svelte', async () => ({
	default: (await import('./tests/ItemViewStub.svelte')).default,
}));

import { scanRouter } from '$lib/scan/scanRouter.svelte';
import { RoomWalk } from '$lib/workflows/roomWalk.svelte';
import { loads } from './tests/ItemViewStub.svelte';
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
		moveTag: vi.fn(async () => undefined),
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

	it('does not load the open item again when a reload re-reads its problems', async () => {
		// ItemView loads in an effect that reads its itemId prop: a prop bound to `walk.up`
		// itself re-runs it for every new `up` object, and each load reports a change that
		// reloads the walk (an endless loop in the app; jsdom only shows it as a count).
		const walk = make();
		render(RoomWalkView, { walk, roomId: 'k' });
		await fireEvent.click(await screen.findByText('Pan'));
		await waitFor(() => expect(screen.getByTestId('walk-clear')).toBeTruthy());
		const before = loads.count;
		await walk.reload();
		await walk.reload();
		await tick();
		expect(loads.count).toBe(before);
	});

	it('says a spare tag can be scanned for an untagged item, and shows the in-use block', async () => {
		const walk = make();
		render(RoomWalkView, { walk, roomId: 'k' });
		walk.up = { itemId: 'pan', name: 'Pan', problems: ['not_tagged'] };
		expect(await screen.findByText(/scan a spare tag now/)).toBeTruthy();
		walk.inUse = { assetId: '000-005', holder: { id: 'saw', name: 'Saw' } };
		expect(await screen.findByText('Move tag here')).toBeTruthy();
		await fireEvent.click(screen.getByRole('button', { name: 'Open that item' }));
		expect(goto).toHaveBeenCalledWith(expect.stringContaining('/items/saw'));
	});
});
