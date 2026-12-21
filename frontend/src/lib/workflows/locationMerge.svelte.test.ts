import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ overview: vi.fn(), page: vi.fn() }));
vi.mock('$lib/api/locations', () => ({
	locations: { overview: mocks.overview, page: mocks.page },
}));
vi.mock('$lib/services/locationMerge', () => ({ locationMergeJob: vi.fn() }));

import { locationMergeKind } from './locationMerge.svelte';

const entry = (id: string, name: string, parentId: string | null, path: string[]) => ({
	id,
	name,
	parentId,
	path: path.map((n) => ({ id: n.toLowerCase(), name: n })),
});

beforeEach(() => {
	mocks.overview.mockResolvedValue({
		locations: [
			entry('room', 'Garage', null, ['Garage']),
			entry('shelf', 'Shelf', 'room', ['Garage', 'Shelf']),
			entry('box', 'Box', 'shelf', ['Garage', 'Shelf', 'Box']),
			entry('cellar', 'Cellar', null, ['Cellar']),
			entry('rack', 'Rack', 'cellar', ['Cellar', 'Rack']),
		],
	});
});

describe('locationMergeKind', () => {
	it('lists every location by name with its path', async () => {
		const found = await locationMergeKind.loadCandidates();

		expect(found.map((c) => c.name)).toEqual(['Box', 'Cellar', 'Garage', 'Rack', 'Shelf']);
		expect(found.find((c) => c.id === 'box')?.detail).toBe('Garage › Shelf');
		expect(found.find((c) => c.id === 'room')?.detail).toBeUndefined();
	});

	it('reads the items directly in a location, gone ones too', async () => {
		mocks.page.mockResolvedValue({
			items: [
				{ id: '1', name: 'Saw', locationId: 'shelf', parentId: 'shelf' },
				{ id: '2', name: 'Drill', locationId: 'shelf', parentId: 'shelf' },
				// inside a container item of the shelf: it travels with the container
				{ id: '3', name: 'Cord', locationId: 'shelf', parentId: 'bag' },
			],
		});

		expect(await locationMergeKind.loadItems('shelf')).toEqual([
			{ id: '1', name: 'Saw' },
			{ id: '2', name: 'Drill' },
		]);
		expect(mocks.page).toHaveBeenCalledWith('shelf', { showGone: true });
	});

	it('refuses a location next to one inside it and one around it', async () => {
		const found = await locationMergeKind.loadCandidates();
		const pick = (id: string) => found.filter((c) => c.id === id);

		expect(locationMergeKind.refuse?.(found.find((c) => c.id === 'box')!, pick('room'))).toMatch(
			/inside/i
		);
		expect(locationMergeKind.refuse?.(found.find((c) => c.id === 'room')!, pick('box'))).toMatch(
			/contains/i
		);
		expect(locationMergeKind.refuse?.(found.find((c) => c.id === 'rack')!, pick('box'))).toBeNull();
	});

	it('says what moves, what is re-parented and deleted', async () => {
		await locationMergeKind.loadCandidates();
		const plan = {
			survivor: { id: 'rack', name: 'Rack' },
			merged: [{ id: 'room', name: 'Garage' }],
			finalName: 'Rack',
			items: [{ id: '1', name: 'Saw' }],
		};

		expect(locationMergeKind.summary(plan)).toBe(
			"1 item moved (lent and gone ones too), 1 sub-location re-parented, 1 location deleted after everything moved. This can't be undone."
		);
	});
});
