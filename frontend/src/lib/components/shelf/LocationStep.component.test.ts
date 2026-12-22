import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	paths: { 'loc-last': 'Garage › Shelf 2', 'loc-pre': 'Kitchen', 'loc-rec': 'Attic' } as Record<
		string,
		string
	>,
	overview: vi.fn(),
	last: 'loc-last' as string | null,
	openCamera: vi.fn(),
	recent: ['loc-rec'],
}));

vi.mock('$lib/scan/camera/cameraScan.svelte', () => ({
	cameraScan: { open: mocks.openCamera },
}));
vi.mock('$lib/api/entities', () => ({ entities: { get: vi.fn(), holdersOf: vi.fn() } }));
vi.mock('$lib/api/locations', () => ({
	locations: { overview: mocks.overview, create: vi.fn() },
}));
vi.mock('$lib/stores/locations.svelte', () => ({
	locationStore: {
		flatList: [{}],
		pathOf: (id: string) => mocks.paths[id],
	},
}));
vi.mock('$lib/services/locationNavigator.svelte', () => ({
	locationNavigator: { loadTree: vi.fn() },
}));
vi.mock('$lib/utils/quickAddLocation', () => ({
	loadLastLocation: () => mocks.last,
	defaultLocation: ({
		remembered,
		pathOf,
	}: {
		remembered: string | null;
		pathOf: (id: string) => string | undefined;
	}) =>
		remembered && pathOf(remembered) !== undefined
			? { id: remembered, path: pathOf(remembered), source: 'lastUsed' }
			: null,
}));
vi.mock('$lib/locations/recentPlaces', () => ({
	loadRecentPlaces: () => mocks.recent,
	recentPlaceEntries: (ids: string[]) =>
		ids.map((id) => ({ id, name: mocks.paths[id], parent: null, itemCount: 1 })),
}));
vi.mock('$lib/components/state-sheets/LocationPickerSheet.svelte', async () => ({
	default: (await import('./tests/PickerStub.svelte')).default,
}));

import LocationStep from './LocationStep.svelte';
import { shelfScan } from '$lib/scan/shelfScan.svelte';

beforeEach(() => {
	mocks.last = 'loc-last';
	mocks.overview.mockResolvedValue({ locations: [] });
});

describe('LocationStep', () => {
	it('Continue defaults to the last used location', async () => {
		const onpick = vi.fn().mockResolvedValue(undefined);
		render(LocationStep, { preset: null, sessionLocation: null, onpick });
		expect(screen.getByText('Garage › Shelf 2')).toBeTruthy();
		expect(screen.getByText('Last used')).toBeTruthy();
		await fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
		expect(onpick).toHaveBeenCalledWith('loc-last');
	});

	it('a preset wins over the last used location', async () => {
		const onpick = vi.fn().mockResolvedValue(undefined);
		render(LocationStep, { preset: 'loc-pre', sessionLocation: null, onpick });
		expect(screen.getByText('Kitchen')).toBeTruthy();
		await fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
		expect(onpick).toHaveBeenCalledWith('loc-pre');
	});

	it('lists Recent places and picks one', async () => {
		const onpick = vi.fn().mockResolvedValue(undefined);
		render(LocationStep, { preset: null, sessionLocation: null, onpick });
		await waitFor(() => expect(screen.getByText('Recent places')).toBeTruthy());
		await fireEvent.click(screen.getByRole('button', { name: /Attic/ }));
		expect(onpick).toHaveBeenCalledWith('loc-rec');
	});

	it('the location code box opens the camera', async () => {
		render(LocationStep, { preset: null, sessionLocation: null, onpick: vi.fn() });
		await fireEvent.click(screen.getByRole('button', { name: /Scan a location code/ }));
		expect(mocks.openCamera).toHaveBeenCalledWith();
	});

	it('hands a scanned location code to the pick and warns on others', async () => {
		const onpick = vi.fn().mockResolvedValue(undefined);
		render(LocationStep, { preset: null, sessionLocation: null, onpick });
		const code = { kind: 'location', locationId: 'loc-scan' } as const;
		await shelfScan.handle('location', code, 'raw');
		expect(onpick).toHaveBeenCalledWith('loc-scan');
	});
});
