import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '$lib/api/client';

const mocks = vi.hoisted(() => ({
	page: vi.fn(),
	create: vi.fn(),
	device: { isWide: false, isTouch: true, isMouse: false, kind: 'touch' },
}));

vi.mock('$app/navigation', () => ({
	goto: vi.fn(),
	pushState: vi.fn(),
	beforeNavigate: vi.fn(),
}));
vi.mock('$lib/stores/device.svelte', () => ({ device: mocks.device }));
vi.mock('$lib/components/item-page/ItemView.svelte', async () => ({
	default: (await import('./ItemViewStub.svelte')).default,
}));
vi.mock('$app/paths', () => ({ resolve: (p: string) => p }));
vi.mock('$app/state', async () => {
	const { params } = await import('./routeParams.svelte');
	return { page: { params, state: {}, url: new URL('http://app.test/locations/x') } };
});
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
import { selectionBar } from '$lib/selection/phoneBar.svelte';
import { params } from './routeParams.svelte';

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
		catchAll: false,
	},
	counts: { items: 38, lent: 2, gone: 1, toFix: 0 },
	subLocations: [
		{
			id: 'top',
			name: 'Top',
			nestedCount: 6,
			toFix: 0,
			catchAll: false,
			photos: [{ itemId: 'i1', imageId: 'p1' }],
		},
		{ id: 'bin', name: 'Bin', nestedCount: 0, toFix: 0, catchAll: false, photos: [] },
	],
	items: [
		{
			id: 'i1',
			name: 'Drill',
			imageId: 'p1',
			assetId: '000-007',
			state: home,
			subLocation: null,
			tags: [],
			locationId: 'shelf',
			problems: 0,
		},
		{
			id: 'i2',
			name: 'Saw',
			imageId: null,
			assetId: null,
			state: home,
			subLocation: null,
			tags: [],
			locationId: 'shelf',
			problems: 0,
		},
	],
	status: READY,
	...extra,
});

beforeEach(() => {
	mocks.device.isWide = false;
	mocks.device.isTouch = true;
	Element.prototype.scrollIntoView = vi.fn();
	window.scrollTo = vi.fn() as typeof window.scrollTo;
	localStorage.clear();
	params.id = 'shelf';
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
		expect(screen.getByRole('button', { name: '38 items' })).toBeInTheDocument();
		expect(screen.getByRole('button', { name: '38 items' }).parentElement?.className).not.toContain(
			'font-record'
		);
		expect(screen.getByRole('link', { name: '2 lent out' })).toBeInTheDocument();
		expect(screen.getByRole('button', { name: '1 gone' })).toBeInTheDocument();
		expect(screen.getByRole('link', { name: 'Add here' })).toHaveAttribute(
			'href',
			'/add?location=shelf'
		);
		expect(mocks.page).toHaveBeenCalledWith('shelf', expect.anything(), expect.anything());
	});

	it('leaves out zero counts and an unset description', async () => {
		mocks.page.mockResolvedValue(
			page({
				counts: { items: 1, lent: 0, gone: 0, toFix: 0 },
				location: { id: 'shelf', name: 'Shelf B', description: '', path: [] },
			})
		);
		render(LocationPage);
		expect(await screen.findByRole('button', { name: '1 item' })).toBeInTheDocument();
		expect(screen.queryByText(/lent out|gone/)).toBeNull();
	});

	it('shows the to fix count as a link to Cleanup scoped to the location, only when open', async () => {
		mocks.page.mockResolvedValue(page({ counts: { items: 38, lent: 2, gone: 1, toFix: 5 } }));
		render(LocationPage);
		const link = await screen.findByRole('link', { name: '5 to fix' });
		expect(link).toHaveAttribute('href', '/cleanup?in=shelf');
	});

	it('has no to fix count when nothing is open', async () => {
		render(LocationPage);
		await screen.findByRole('heading', { name: 'Shelf B' });
		expect(screen.queryByText(/to fix/)).toBeNull();
	});

	it('badges the cells and tiles that have problems and no others', async () => {
		const base = page();
		mocks.page.mockResolvedValue({
			...base,
			subLocations: [{ ...base.subLocations[0], toFix: 3 }, base.subLocations[1]],
			items: base.items.map((item, i) => ({ ...item, problems: i === 0 ? 2 : 0 })),
		});
		render(LocationPage);
		await screen.findByRole('heading', { name: 'Shelf B' });
		const badges = document.querySelectorAll('[data-problem-badge]');
		expect(badges).toHaveLength(2);
		expect(
			within(screen.getByRole('link', { name: /^Top/ })).getByText('3 to fix')
		).toBeInTheDocument();
		expect(screen.getByText('2 to fix')).toBeInTheDocument();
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

	it('marks a catch-all location on the hero card and on its tile, and no other', async () => {
		render(LocationPage);
		await screen.findByRole('heading', { name: 'Shelf B' });
		expect(screen.queryByLabelText('Catch-all location')).not.toBeInTheDocument();
		expect(screen.queryByText('Catch-all')).not.toBeInTheDocument();

		mocks.page.mockResolvedValue(
			page({
				location: {
					id: 'shelf',
					name: 'Shelf B',
					description: '',
					path: [{ id: 'shelf', name: 'Shelf B' }],
					catchAll: true,
				},
				subLocations: [{ id: 'bin', name: 'Bin', nestedCount: 0, catchAll: true, photos: [] }],
			})
		);
		cleanup();
		render(LocationPage);
		const hero = (await screen.findByRole('heading', { name: 'Shelf B' })).closest('div')!;
		expect(within(hero.parentElement!).getByText('Catch-all')).toBeInTheDocument();
		const tile = screen.getByRole('link', { name: /^Bin/ });
		expect(within(tile).getByLabelText('Catch-all location')).toBeInTheDocument();
	});

	it('has the catch-all switch in the settings sheet, reflecting the flag', async () => {
		mocks.page.mockResolvedValue(
			page({
				location: {
					id: 'shelf',
					name: 'Shelf B',
					description: '',
					path: [{ id: 'shelf', name: 'Shelf B' }],
					catchAll: true,
				},
			})
		);
		render(LocationPage);
		await fireEvent.click(await screen.findByRole('button', { name: 'Location settings' }));
		expect(await screen.findByRole('switch', { name: /real home/ })).toBeChecked();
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
		await waitFor(() =>
			expect(
				screen.getByText('Nothing directly here. Tick Include sub-locations')
			).toBeInTheDocument()
		);
	});

	describe('Include sub-locations', () => {
		const lastOptions = () => mocks.page.mock.calls.at(-1)?.[1];

		it('is off at first and loads only the items directly here', async () => {
			render(LocationPage);
			const sw = await screen.findByRole('switch', { name: 'Include sub-locations' });
			expect(sw).toHaveAttribute('aria-checked', 'false');
			expect(lastOptions()).toMatchObject({ includeSub: false, showGone: false });
		});

		it('ticking it loads everything inside, names each cell sub-location, and is remembered', async () => {
			const { unmount } = render(LocationPage);
			mocks.page.mockResolvedValue(
				page({
					items: [
						{
							id: 'i3',
							name: 'Nails',
							imageId: null,
							assetId: null,
							state: home,
							subLocation: { id: 'top', name: 'Top' },
						},
					],
				})
			);
			await fireEvent.click(await screen.findByRole('switch', { name: 'Include sub-locations' }));
			await waitFor(() => expect(lastOptions()).toMatchObject({ includeSub: true }));
			// On its own line that wraps, so a long name is never cut to "S...".
			const sub = await screen.findByText('Top', { selector: 'span.block' });
			expect(sub.className).toContain('break-words');
			expect(sub.className).not.toContain('truncate');
			unmount();

			render(LocationPage);
			expect(await screen.findByRole('switch', { name: 'Include sub-locations' })).toHaveAttribute(
				'aria-checked',
				'true'
			);
			await waitFor(() => expect(lastOptions()).toMatchObject({ includeSub: true }));
		});
	});

	describe('Count links', () => {
		const lastOptions = () => mocks.page.mock.calls.at(-1)?.[1];

		it('lent out opens Search with this location and the Lent out filter', async () => {
			render(LocationPage);
			expect(await screen.findByRole('link', { name: '2 lent out' })).toHaveAttribute(
				'href',
				'/search?loc=shelf&state=lent'
			);
		});

		it('items turns Include sub-locations on', async () => {
			render(LocationPage);
			await fireEvent.click(await screen.findByRole('button', { name: '38 items' }));
			await waitFor(() => expect(lastOptions()).toMatchObject({ includeSub: true }));
			expect(screen.getByRole('switch', { name: 'Include sub-locations' })).toHaveAttribute(
				'aria-checked',
				'true'
			);
		});

		it('gone shows gone items with a removable chip, and is not remembered', async () => {
			const { unmount } = render(LocationPage);
			await fireEvent.click(await screen.findByRole('button', { name: '1 gone' }));
			await waitFor(() =>
				expect(lastOptions()).toMatchObject({ includeSub: true, showGone: true })
			);
			const chip = await screen.findByRole('button', { name: /Showing gone/ });
			await fireEvent.click(chip);
			await waitFor(() => expect(lastOptions()).toMatchObject({ showGone: false }));
			expect(screen.queryByRole('button', { name: /Showing gone/ })).toBeNull();

			await fireEvent.click(screen.getByRole('button', { name: '1 gone' }));
			await screen.findByRole('button', { name: /Showing gone/ });
			unmount();
			render(LocationPage);
			await screen.findByRole('switch', { name: 'Include sub-locations' });
			expect(lastOptions()).toMatchObject({ showGone: false });
			expect(screen.queryByRole('button', { name: /Showing gone/ })).toBeNull();
		});
	});

	it('starts Show gone off again on another location', async () => {
		render(LocationPage);
		await fireEvent.click(await screen.findByRole('button', { name: '1 gone' }));
		await screen.findByRole('button', { name: /Showing gone/ });

		params.id = 'top';
		await waitFor(() =>
			expect(mocks.page).toHaveBeenLastCalledWith('top', expect.anything(), expect.anything())
		);
		await waitFor(() => expect(screen.queryByRole('button', { name: /Showing gone/ })).toBeNull());
		expect(mocks.page.mock.calls.at(-1)?.[1]).toMatchObject({ showGone: false });
	});

	describe('Stamps', () => {
		it('stamps an overdue item Overdue and a gone item Gone', async () => {
			const loan = {
				lentTo: 'Jonas',
				lentSince: null,
				dueBack: null,
				overdue: true,
				dueToday: false,
				daysOverdue: 3,
			};
			mocks.page.mockResolvedValue(
				page({
					items: [
						{
							id: 'i1',
							name: 'Drill',
							imageId: null,
							assetId: null,
							state: { status: 'lent', loan },
							subLocation: null,
						},
						{
							id: 'i2',
							name: 'Saw',
							imageId: null,
							assetId: null,
							state: { status: 'gone', loan: null },
							subLocation: null,
						},
					],
				})
			);
			render(LocationPage);
			expect(
				within(await screen.findByRole('link', { name: /Drill/ })).getByText('Overdue')
			).toBeInTheDocument();
			expect(
				within(screen.getByRole('link', { name: /Saw/ })).getByText('Gone')
			).toBeInTheDocument();
		});
	});

	describe('Empty states', () => {
		it('points at Include sub-locations when only sub-locations hold items', async () => {
			mocks.page.mockResolvedValue(page({ items: [] }));
			render(LocationPage);
			expect(
				await screen.findByText('Nothing directly here. Tick Include sub-locations')
			).toBeInTheDocument();
		});

		it('says Empty with the gear hint when nothing is inside', async () => {
			mocks.page.mockResolvedValue(
				page({ items: [], subLocations: [], counts: { items: 0, lent: 0, gone: 0 } })
			);
			render(LocationPage);
			expect(
				await screen.findByText('Empty. Delete it from the settings (gear)')
			).toBeInTheDocument();
		});
	});

	describe('Detail pane', () => {
		const detail = () => screen.queryByTestId('detail');

		it('on the phone an item cell is a plain link to the item page', async () => {
			render(LocationPage);
			const cell = await screen.findByRole('link', { name: /Drill/ });
			await fireEvent.click(cell);
			expect(detail()).toBeNull();
			expect(cell).toHaveAttribute('href', '/items/i1');
		});

		it('from 1024px an opened item replaces the grid with a Back control; Esc closes it', async () => {
			mocks.device.isWide = true;
			mocks.device.isTouch = false;
			render(LocationPage);
			await fireEvent.click(await screen.findByRole('link', { name: /Drill/ }));
			expect(detail()).toHaveTextContent('Detail of i1');
			expect(screen.queryByRole('heading', { name: 'Shelf B' })).toBeNull();

			await fireEvent.click(screen.getByRole('button', { name: 'Back to items' }));
			expect(detail()).toBeNull();
			expect(screen.getByRole('heading', { name: 'Shelf B' })).toBeVisible();

			await fireEvent.click(screen.getByRole('link', { name: /Saw/ }));
			expect(detail()).toHaveTextContent('Detail of i2');
			await fireEvent.keyDown(document.body, { key: 'Escape' });
			expect(detail()).toBeNull();
		});

		it('from 1280px the item shows beside the grid', async () => {
			mocks.device.isWide = true;
			window.matchMedia = ((query: string) => ({
				matches: true,
				media: query,
				addEventListener: () => {},
				removeEventListener: () => {},
			})) as unknown as typeof window.matchMedia;
			render(LocationPage);
			await fireEvent.click(await screen.findByRole('link', { name: /Drill/ }));
			expect(detail()).toHaveTextContent('Detail of i1');
			expect(screen.getByRole('heading', { name: 'Shelf B' })).toBeVisible();
			// @ts-expect-error restore jsdom's lack of matchMedia
			delete window.matchMedia;
		});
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

	describe('Move here', () => {
		it('opens the move task with this location as the Destination, on touch devices', async () => {
			render(LocationPage);
			expect(await screen.findByRole('link', { name: 'Move here' })).toHaveAttribute(
				'href',
				'/move?to=shelf'
			);
		});

		it('is absent on mouse devices', async () => {
			mocks.device.isTouch = false;
			render(LocationPage);
			await screen.findByRole('link', { name: 'Add here' });
			expect(screen.queryByRole('link', { name: 'Move here' })).toBeNull();
			mocks.device.isTouch = true;
		});
	});

	describe('Selection', () => {
		it('Select turns select mode on: cells toggle instead of opening, with round checks and the phone bar', async () => {
			render(LocationPage);
			await fireEvent.click(await screen.findByRole('button', { name: 'Select' }));
			expect(screen.queryByRole('link', { name: /Drill/ })).toBeNull();
			await fireEvent.click(screen.getByRole('button', { name: /Drill/ }));
			expect(screen.getByRole('button', { name: /Drill/ })).toHaveAttribute('aria-pressed', 'true');
			expect(selectionBar.bar?.count).toBe(1);
			await fireEvent.click(screen.getByRole('button', { name: /Drill/ }));
			expect(selectionBar.bar?.count).toBe(0);
		});

		it('a long press on a cell enters select mode with it ticked', async () => {
			vi.useFakeTimers();
			try {
				render(LocationPage);
				const cell = await vi.waitFor(() => screen.getByRole('link', { name: /Saw/ }));
				await fireEvent.mouseDown(cell);
				vi.advanceTimersByTime(600);
				await fireEvent.mouseUp(cell);
				expect(screen.getByRole('button', { name: /Saw/ })).toHaveAttribute('aria-pressed', 'true');
				expect(selectionBar.bar?.count).toBe(1);
			} finally {
				vi.useRealTimers();
			}
		});

		it('Select all takes the items the grid shows, then reads Clear all', async () => {
			render(LocationPage);
			await fireEvent.click(await screen.findByRole('button', { name: 'Select' }));
			await fireEvent.click(screen.getByRole('button', { name: 'Select all' }));
			expect(selectionBar.bar?.count).toBe(2);
			await fireEvent.click(screen.getByRole('button', { name: 'Clear all' }));
			expect(selectionBar.bar?.count ?? 0).toBe(0);
		});

		it('Select all follows what the grid shows after Show gone', async () => {
			const goneItem = {
				id: 'g1',
				name: 'Lamp',
				imageId: null,
				assetId: null,
				state: { status: 'gone', loan: null },
				subLocation: null,
				tags: [],
				locationId: 'shelf',
			};
			mocks.page.mockImplementation(async (_id, options) =>
				page(options.showGone ? { items: [...page().items, goneItem] } : {})
			);
			render(LocationPage);
			await fireEvent.click(await screen.findByRole('button', { name: '1 gone' }));
			await screen.findByRole('button', { name: /Showing gone/ });
			await fireEvent.click(await screen.findByRole('button', { name: 'Select' }));
			await fireEvent.click(screen.getByRole('button', { name: 'Select all' }));
			expect(selectionBar.bar?.count).toBe(3);
		});

		it('is cleared on leaving the page', async () => {
			const { unmount } = render(LocationPage);
			await fireEvent.click(await screen.findByRole('button', { name: 'Select' }));
			await fireEvent.click(screen.getByRole('button', { name: /Drill/ }));
			expect(selectionBar.bar).not.toBeNull();
			unmount();
			expect(selectionBar.bar).toBeNull();
		});
	});
});
