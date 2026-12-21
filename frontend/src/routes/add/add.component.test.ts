import { render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	goto: vi.fn(),
	search: '',
	loadTree: vi.fn(),
	pathOf: vi.fn(),
	flatList: [{}] as unknown[],
	lastLocation: null as string | null,
}));
vi.mock('$app/navigation', () => ({ goto: mocks.goto }));
vi.mock('$app/paths', () => ({ resolve: (p: string) => p }));
vi.mock('$app/state', () => ({
	page: {
		get url() {
			return new URL(`http://localhost/add${mocks.search}`);
		},
	},
}));
vi.mock('$lib/services/tokenRefresh', () => ({ getInitPromise: () => Promise.resolve() }));
vi.mock('$lib/utils/routeGuard', () => ({ applyRouteGuard: () => true }));
vi.mock('$lib/services/locationNavigator.svelte', () => ({
	locationNavigator: { loadTree: mocks.loadTree },
}));
vi.mock('$lib/stores/locations.svelte', () => ({
	locationStore: {
		pathOf: mocks.pathOf,
		get flatList() {
			return mocks.flatList;
		},
		tree: [],
	},
}));
vi.mock('$lib/utils/quickAddLocation', async (importOriginal) => ({
	...(await importOriginal<typeof import('$lib/utils/quickAddLocation')>()),
	loadLastLocation: () => mocks.lastLocation,
}));
vi.mock('$lib/components/state-sheets/LocationPickerSheet.svelte', async () => ({
	default: (await import('$lib/components/quick-add/tests/LocationPickerStub.svelte')).default,
}));
vi.mock('$lib/stores/device.svelte', () => ({
	device: { isTouch: false, isMouse: true, isWide: false },
}));

import { quickAdd } from '$lib/workflows/quickAdd.svelte';
import AddPage from './+page.svelte';

beforeEach(() => {
	mocks.goto.mockReset();
	mocks.loadTree.mockReset();
	mocks.search = '';
	mocks.lastLocation = null;
	mocks.flatList = [{}];
	mocks.pathOf.mockImplementation((id: string) => ({ a: 'Garage › Shelf A', b: 'Attic' })[id]);
	quickAdd.form.reset();
});

describe('/add', () => {
	it('works on a mouse device and starts empty', async () => {
		render(AddPage);
		expect(await screen.findByLabelText('Name')).toHaveValue('');
		expect(screen.getByText('Name and location needed')).toBeInTheDocument();
	});

	it('?location= presets the location as From location page and leaves the URL', async () => {
		mocks.search = '?location=a';
		render(AddPage);
		expect(await screen.findByText('From location page')).toBeInTheDocument();
		expect(screen.getByRole('button', { name: /Garage › Shelf A/ })).toBeInTheDocument();
		await waitFor(() =>
			expect(mocks.goto).toHaveBeenCalledWith('/add', {
				replaceState: true,
				keepFocus: true,
				noScroll: true,
			})
		);
	});

	it('else the last location used, as Last used', async () => {
		mocks.lastLocation = 'b';
		render(AddPage);
		expect(await screen.findByText('Last used')).toBeInTheDocument();
		expect(mocks.goto).not.toHaveBeenCalled();
	});

	it('a remembered location that no longer exists is not offered', async () => {
		mocks.lastLocation = 'deleted';
		render(AddPage);
		await screen.findByLabelText('Name');
		expect(screen.queryByText('Last used')).toBeNull();
		expect(screen.getByRole('button', { name: 'Choose a location' })).toBeInTheDocument();
	});

	it('loads the location tree first when it is not loaded', async () => {
		mocks.flatList = [];
		mocks.loadTree.mockResolvedValue(undefined);
		render(AddPage);
		await screen.findByLabelText('Name');
		expect(mocks.loadTree).toHaveBeenCalled();
	});
});
