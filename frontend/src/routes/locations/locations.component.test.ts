import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ overview: vi.fn(), create: vi.fn() }));

vi.mock('$lib/api/locations', () => ({
	locations: { overview: mocks.overview, create: mocks.create },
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

import { shell } from '$lib/stores/shell.svelte';
import Locations from './+page.svelte';

const place = (
	id: string,
	name: string,
	parentId: string | null,
	itemCount: number,
	extra = {}
) => ({
	id,
	name,
	parentId,
	path: [{ id, name }],
	itemCount,
	lentCount: 0,
	directCount: 0,
	catchAll: false,
	photos: [],
	...extra,
});

const READY = { building: false, refreshing: false, indexed: 9, total: 9, updated_at: null };

beforeEach(() => {
	mocks.overview.mockReset().mockResolvedValue({
		status: READY,
		locations: [
			place('garage', 'Garage', null, 51, {
				lentCount: 2,
				directCount: 3,
				photos: [{ itemId: 'i1', imageId: 'p1' }],
			}),
			place('attic', 'Attic', null, 0),
			place('shelf', 'Shelf', 'garage', 10, { catchAll: true }),
			place('top', 'Top', 'shelf', 6),
			place('box', 'Box', 'garage', 3),
			place('lights', 'Lights bag', 'box', 5),
		],
	});
});

describe('Locations screen', () => {
	it('marks a catch-all location in the outline with the inbox icon, and no other', async () => {
		render(Locations);
		const shelf = (await screen.findByRole('link', { name: 'Shelf' })).closest('li')!;
		expect(within(shelf).getByLabelText('Catch-all location')).toBeInTheDocument();
		const box = screen.getByRole('link', { name: 'Box' }).closest('li')!;
		expect(within(box).queryByLabelText('Catch-all location')).not.toBeInTheDocument();
	});

	it('shows one card per Room A-Z with its count line, outline and links', async () => {
		render(Locations);
		const garage = await screen.findByRole('link', { name: 'Garage' });
		expect(garage).toHaveAttribute('href', '/locations/garage');
		expect(screen.getByText('51 items · 2 lent')).toBeInTheDocument();
		expect(screen.getByText('3 directly here')).toBeInTheDocument();
		const names = screen.getAllByRole('link').map((a) => a.textContent?.trim());
		expect(names.indexOf('Attic')).toBeLessThan(names.indexOf('Garage'));
		expect(screen.getByText('No sub-locations.')).toBeInTheDocument();
		expect(screen.getByRole('link', { name: 'Top' })).toHaveAttribute('href', '/locations/top');
		expect(screen.getByRole('link', { name: 'Lights bag' })).toHaveAttribute(
			'href',
			'/locations/lights'
		);
	});

	it('filters over names: only Rooms with a match, strips hidden, matches marked', async () => {
		render(Locations);
		await screen.findByRole('link', { name: 'Garage' });
		await fireEvent.input(screen.getByRole('textbox', { name: 'Filter locations' }), {
			target: { value: 'BOX' },
		});
		expect(screen.queryByRole('link', { name: 'Attic' })).not.toBeInTheDocument();
		expect(screen.queryByText('3 directly here')).not.toBeInTheDocument();
		expect(screen.queryByRole('link', { name: 'Shelf' })).not.toBeInTheDocument();
		const garage = screen.getByRole('link', { name: 'Garage' }).closest('article')!;
		expect(within(garage).getByRole('link', { name: 'Box' }).className).toContain('bg-brass-wash');
		expect(within(garage).getByRole('link', { name: 'Garage' }).className).not.toContain(
			'bg-brass-wash'
		);
	});

	it('says so when nothing matches', async () => {
		render(Locations);
		await screen.findByRole('link', { name: 'Garage' });
		await fireEvent.input(screen.getByRole('textbox', { name: 'Filter locations' }), {
			target: { value: 'zzz' },
		});
		expect(screen.getByText('No location called that.')).toBeInTheDocument();
	});

	it('looks again while the index builds', async () => {
		mocks.overview.mockReset().mockResolvedValue({
			status: { ...READY, building: true, indexed: 1, total: 9 },
			locations: [],
		});
		render(Locations);
		await waitFor(() => expect(screen.getByText('Indexing 1 of 9 items…')).toBeInTheDocument());
	});

	it('+ New location adds a Room card in A-Z position and stays on the screen', async () => {
		mocks.create.mockResolvedValue({ id: 'cellar' });
		render(Locations);
		await screen.findByRole('link', { name: 'Garage' });
		mocks.overview.mockResolvedValue({
			status: READY,
			locations: [
				place('garage', 'Garage', null, 51),
				place('attic', 'Attic', null, 0),
				place('cellar', 'Cellar', null, 0),
			],
		});
		await fireEvent.click(screen.getByRole('button', { name: '+ New location' }));
		await fireEvent.input(screen.getByRole('textbox', { name: 'Name' }), {
			target: { value: 'Cellar' },
		});
		await fireEvent.click(screen.getByRole('button', { name: 'Create' }));
		const cellar = await screen.findByRole('link', { name: 'Cellar' });
		expect(mocks.create).toHaveBeenCalledWith({ name: 'Cellar', parent_id: null });
		const names = screen.getAllByRole('link').map((a) => a.textContent?.trim());
		expect(names.indexOf('Attic')).toBeLessThan(names.indexOf('Cellar'));
		expect(names.indexOf('Cellar')).toBeLessThan(names.indexOf('Garage'));
		expect(cellar).toHaveAttribute('href', '/locations/cellar');
	});

	it("+ New inside Room adds a row to that Room's outline", async () => {
		mocks.create.mockResolvedValue({ id: 'bench' });
		render(Locations);
		const garage = (await screen.findByRole('link', { name: 'Garage' })).closest('article')!;
		mocks.overview.mockResolvedValue({
			status: READY,
			locations: [place('garage', 'Garage', null, 51), place('bench', 'Bench', 'garage', 0)],
		});
		await fireEvent.click(within(garage).getByRole('button', { name: '+ New inside Garage' }));
		await fireEvent.input(screen.getByRole('textbox', { name: 'Name' }), {
			target: { value: 'Bench' },
		});
		await fireEvent.click(screen.getByRole('button', { name: 'Create' }));
		expect(mocks.create).toHaveBeenCalledWith({ name: 'Bench', parent_id: 'garage' });
		const row = await within(garage).findByRole('link', { name: 'Bench' });
		expect(row).toHaveAttribute('href', '/locations/bench');
	});

	it('offers no New controls while filtering', async () => {
		render(Locations);
		await screen.findByRole('link', { name: 'Garage' });
		await fireEvent.input(screen.getByRole('textbox', { name: 'Filter locations' }), {
			target: { value: 'box' },
		});
		expect(screen.queryByRole('button', { name: '+ New location' })).not.toBeInTheDocument();
	});

	it('sets counts in the interface face and names in Courier (the Typed Record Rule)', async () => {
		render(Locations);
		const garage = await screen.findByRole('link', { name: 'Garage' });
		expect(garage.className).toContain('font-record');
		expect(screen.getByText('51 items · 2 lent').className).not.toContain('font-record');
		const shelf = screen.getByRole('link', { name: 'Shelf' }).closest('li')!;
		expect(within(shelf).getByText('10').className).not.toContain('font-record');
		const lights = screen.getByRole('link', { name: 'Lights bag' }).parentElement!;
		expect(within(lights).getByText('5').className).not.toContain('font-record');
	});

	it('reads "empty", not 0, for an empty place in a deeper run', async () => {
		mocks.overview.mockResolvedValue({
			status: READY,
			locations: [
				place('garage', 'Garage', null, 3),
				place('box', 'Box', 'garage', 3),
				place('bag', 'Bag', 'box', 0),
			],
		});
		render(Locations);
		const bag = (await screen.findByRole('link', { name: 'Bag' })).parentElement!;
		expect(bag).toHaveTextContent('Bag empty');
		expect(bag).not.toHaveTextContent('0');
	});

	it('takes the whole content pane of the wide shell while it is open, and gives it back', async () => {
		const { unmount } = render(Locations);
		await screen.findByRole('link', { name: 'Garage' });
		expect(shell.fullWidth).toBe(true);
		unmount();
		expect(shell.fullWidth).toBe(false);
	});
});
