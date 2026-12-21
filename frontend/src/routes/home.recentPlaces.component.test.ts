import { render, screen, waitFor, within } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	recent: vi.fn(),
	overview: vi.fn(),
	draftSummary: vi.fn(),
}));

vi.mock('$lib/stores/device.svelte', () => ({
	device: { kind: 'touch', isMouse: false, isTouch: true, isWide: false },
}));
vi.mock('$lib/api/search', () => ({ search: { query: mocks.recent } }));
vi.mock('$lib/api/locations', () => ({ locations: { overview: mocks.overview } }));
vi.mock('$lib/api/items', () => ({ items: { getThumbnail: vi.fn() } }));
vi.mock('$lib/services/quickAddDraftStore', () => ({
	idbDraftStore: { summary: mocks.draftSummary },
}));
vi.mock('$lib/services/tokenRefresh', () => ({ getInitPromise: () => Promise.resolve() }));
vi.mock('$lib/utils/routeGuard', async (importOriginal) => ({
	...(await importOriginal<typeof import('$lib/utils/routeGuard')>()),
	routeGuards: { home: () => true },
}));

import Home from './+page.svelte';

const READY = { building: false, refreshing: false, indexed: 9, total: 9, updated_at: null };
const entry = (id: string, path: string[], itemCount: number) => ({
	id,
	name: path[path.length - 1],
	parentId: null,
	path: path.map((name, i) => ({ id: i === path.length - 1 ? id : `p-${name}`, name })),
	itemCount,
	lentCount: 0,
	directCount: 0,
	photos: [],
});

beforeEach(() => {
	localStorage.clear();
	mocks.draftSummary.mockReset().mockResolvedValue(null);
	mocks.recent.mockReset().mockResolvedValue({
		hits: [],
		total: 0,
		offset: 0,
		limit: 8,
		status: READY,
		did_you_mean: null,
	});
	mocks.overview.mockReset().mockResolvedValue({
		locations: [
			entry('garage', ['Garage'], 40),
			entry('shelf', ['Garage', 'Shelf B'], 38),
			entry('attic', ['Attic'], 7),
		],
		status: READY,
	});
});

describe('Home Recent places', () => {
	it('lists the visited places newest first, name large, parent above, with the count', async () => {
		localStorage.setItem('hbc.recentPlaces', JSON.stringify(['shelf', 'attic']));
		render(Home);
		const section = await screen.findByRole('region', { name: 'Recent places' });
		const links = within(section).getAllByRole('link');
		expect(links.map((l) => l.getAttribute('href'))).toEqual([
			'/locations/shelf',
			'/locations/attic',
		]);
		expect(within(links[0]).getByText('Garage')).toBeInTheDocument();
		expect(within(links[0]).getByText('Shelf B')).toBeInTheDocument();
		expect(within(links[0]).getByText('38 items')).toBeInTheDocument();
	});

	it('drops ids that no longer exist', async () => {
		localStorage.setItem('hbc.recentPlaces', JSON.stringify(['deleted', 'attic']));
		render(Home);
		const section = await screen.findByRole('region', { name: 'Recent places' });
		expect(within(section).getAllByRole('link')).toHaveLength(1);
	});

	it('is hidden when nothing was visited or nothing is left', async () => {
		render(Home);
		await waitFor(() => expect(screen.getByText('Nothing added yet.')).toBeInTheDocument());
		expect(screen.queryByText('Recent places')).not.toBeInTheDocument();
		expect(mocks.overview).not.toHaveBeenCalled();
	});

	it('is hidden when every stored id is gone', async () => {
		localStorage.setItem('hbc.recentPlaces', JSON.stringify(['deleted']));
		render(Home);
		await waitFor(() => expect(mocks.overview).toHaveBeenCalled());
		expect(screen.queryByText('Recent places')).not.toBeInTheDocument();
	});
});
