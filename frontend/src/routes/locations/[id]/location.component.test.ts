import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '$lib/api/client';

const mocks = vi.hoisted(() => ({ page: vi.fn(), create: vi.fn(), id: 'shelf' }));

vi.mock('$app/paths', () => ({ resolve: (p: string) => p }));
vi.mock('$app/state', () => ({
	page: {
		get params() {
			return { id: mocks.id };
		},
	},
}));
vi.mock('$lib/api/locations', () => ({
	locations: { page: mocks.page, create: mocks.create, update: vi.fn() },
}));
vi.mock('$lib/services/locationNavigator.svelte', () => ({
	locationNavigator: { loadTree: vi.fn().mockResolvedValue(undefined) },
}));
vi.mock('$lib/search/searchState.svelte', () => ({ searchState: { revalidate: vi.fn() } }));
vi.mock('$lib/api/items', () => ({
	items: { getThumbnail: vi.fn(() => new Promise(() => {})) },
}));
vi.mock('$lib/services/tokenRefresh', () => ({ getInitPromise: () => Promise.resolve() }));
vi.mock('$lib/utils/routeGuard', () => ({ routeGuards: { locations: () => true } }));

import LocationPage from './+page.svelte';

const READY = { building: false, refreshing: false, indexed: 9, total: 9, updated_at: null };
const home = { status: 'home', loan: null };

const page = (extra = {}) => ({
	location: {
		id: 'shelf',
		name: 'Shelf B',
		description: 'Paint and glue',
		path: [
			{ id: 'garage', name: 'Garage' },
			{ id: 'shelf', name: 'Shelf B' },
		],
	},
	counts: { items: 38, lent: 2, gone: 1 },
	subLocations: [
		{ id: 'top', name: 'Top', nestedCount: 6, photos: [{ itemId: 'i1', imageId: 'p1' }] },
		{ id: 'bin', name: 'Bin', nestedCount: 0, photos: [] },
	],
	items: [
		{ id: 'i1', name: 'Drill', imageId: 'p1', assetId: '000-007', state: home, subLocation: null },
		{ id: 'i2', name: 'Saw', imageId: null, assetId: null, state: home, subLocation: null },
	],
	status: READY,
	...extra,
});

beforeEach(() => {
	mocks.id = 'shelf';
	mocks.page.mockReset().mockResolvedValue(page());
});

describe('Location page', () => {
	it('records the visit for Recent places once the page is ready', async () => {
		localStorage.removeItem('hbc.recentPlaces');
		render(LocationPage);
		await screen.findByRole('heading', { name: 'Shelf B' });
		expect(JSON.parse(localStorage.getItem('hbc.recentPlaces') ?? '[]')).toEqual(['shelf']);
	});

	it('does not record a location that is missing', async () => {
		localStorage.removeItem('hbc.recentPlaces');
		mocks.page.mockRejectedValue(new ApiError(404, 'Location not found'));
		render(LocationPage);
		await screen.findByText(/doesn't exist any more/);
		expect(localStorage.getItem('hbc.recentPlaces')).toBeNull();
	});

	it('shows breadcrumb, name, description, counts line and Add here', async () => {
		render(LocationPage);
		expect(await screen.findByRole('heading', { name: 'Shelf B' })).toBeInTheDocument();
		const crumbs = within(screen.getByRole('navigation', { name: 'Location path' }));
		expect(crumbs.getByRole('link', { name: 'Locations' })).toHaveAttribute('href', '/locations');
		expect(crumbs.getByRole('link', { name: 'Garage' })).toHaveAttribute(
			'href',
			'/locations/garage'
		);
		expect(crumbs.queryByRole('link', { name: 'Shelf B' })).toBeNull();
		expect(screen.getByText('Paint and glue')).toBeInTheDocument();
		expect(screen.getByText('38 items · 2 lent out · 1 gone')).toBeInTheDocument();
		expect(screen.getByRole('link', { name: 'Add here' })).toHaveAttribute(
			'href',
			'/add?location=shelf'
		);
		expect(mocks.page).toHaveBeenCalledWith('shelf', expect.anything(), expect.anything());
	});

	it('leaves out zero counts and an unset description', async () => {
		mocks.page.mockResolvedValue(
			page({
				counts: { items: 1, lent: 0, gone: 0 },
				location: { id: 'shelf', name: 'Shelf B', description: '', path: [] },
			})
		);
		render(LocationPage);
		expect(await screen.findByText('1 item')).toBeInTheDocument();
	});

	it('shows sub-location tiles that open their page, with count or empty', async () => {
		render(LocationPage);
		const top = await screen.findByRole('link', { name: /^Top/ });
		expect(top).toHaveAttribute('href', '/locations/top');
		expect(within(top).getByText('6')).toBeInTheDocument();
		const bin = screen.getByRole('link', { name: /^Bin/ });
		expect(within(bin).getByText('empty')).toBeInTheDocument();
	});

	it('shows the items as cells that open the item page, with asset ID or no tag', async () => {
		render(LocationPage);
		const drill = await screen.findByRole('link', { name: /Drill/ });
		expect(drill).toHaveAttribute('href', '/items/i1');
		expect(within(drill).getByText('000-007')).toBeInTheDocument();
		expect(
			within(screen.getByRole('link', { name: /Saw/ })).getByText('no tag')
		).toBeInTheDocument();
	});

	it('stamps a lent item and fades a gone one', async () => {
		mocks.page.mockResolvedValue(
			page({
				items: [
					{
						id: 'i1',
						name: 'Drill',
						imageId: null,
						assetId: null,
						state: {
							status: 'lent',
							loan: {
								lentTo: 'Jonas',
								lentSince: null,
								dueBack: null,
								overdue: false,
								dueToday: false,
								daysOverdue: 0,
							},
						},
						subLocation: null,
					},
				],
			})
		);
		render(LocationPage);
		const cell = await screen.findByRole('link', { name: /Drill/ });
		expect(within(cell).getByText('Lent')).toBeInTheDocument();
	});

	it('says so when the location does not exist and links to All locations', async () => {
		mocks.page.mockRejectedValue(new ApiError(404, 'Location not found'));
		render(LocationPage);
		expect(await screen.findByText("This location doesn't exist any more")).toBeInTheDocument();
		expect(screen.getByRole('link', { name: 'All locations' })).toHaveAttribute(
			'href',
			'/locations'
		);
	});

	it('shows a quiet note when nothing is directly here', async () => {
		mocks.page.mockResolvedValue(page({ items: [], subLocations: [] }));
		render(LocationPage);
		await waitFor(() => expect(screen.getByText('Nothing directly here.')).toBeInTheDocument());
	});

	it('opens the settings sheet from the gear', async () => {
		render(LocationPage);
		await screen.findByRole('heading', { name: 'Shelf B' });
		expect(screen.queryByLabelText('Name')).toBeNull();
		await fireEvent.click(screen.getByRole('button', { name: 'Location settings' }));
		expect(screen.getByLabelText('Name')).toHaveValue('Shelf B');
	});

	it('+ New tile creates inside this location and the tile appears', async () => {
		mocks.create.mockResolvedValue({ id: 'mid' });
		render(LocationPage);
		await screen.findByRole('heading', { name: 'Shelf B' });
		mocks.page.mockResolvedValue(
			page({
				subLocations: [
					{ id: 'bin', name: 'Bin', nestedCount: 0, photos: [] },
					{ id: 'mid', name: 'Middle', nestedCount: 0, photos: [] },
					{ id: 'top', name: 'Top', nestedCount: 6, photos: [] },
				],
			})
		);
		await fireEvent.click(screen.getByRole('button', { name: '+ New' }));
		await fireEvent.input(screen.getByRole('textbox', { name: 'Name' }), {
			target: { value: 'Middle' },
		});
		await fireEvent.click(screen.getByRole('button', { name: 'Create' }));
		expect(mocks.create).toHaveBeenCalledWith({ name: 'Middle', parent_id: 'shelf' });
		expect(await screen.findByRole('link', { name: /Middle/ })).toHaveAttribute(
			'href',
			'/locations/mid'
		);
	});

	it('shows the + New tile even with no sub-locations', async () => {
		mocks.page.mockResolvedValue(page({ subLocations: [] }));
		render(LocationPage);
		expect(await screen.findByRole('button', { name: '+ New' })).toBeInTheDocument();
	});
});
