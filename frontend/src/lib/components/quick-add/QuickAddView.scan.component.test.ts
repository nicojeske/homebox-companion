import { render, screen } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	toast: vi.fn(),
	pathOf: vi.fn(),
	matchItems: vi.fn(),
	lookup: vi.fn(),
	quickAdd: vi.fn(),
	problems: vi.fn(),
}));
vi.mock('$lib/api/items', () => ({
	items: {
		quickAdd: mocks.quickAdd,
		problems: mocks.problems,
		likelyDuplicates: vi.fn().mockResolvedValue({ candidates: [] }),
		uploadAttachment: vi.fn(),
		get: vi.fn(),
		fromDraft: vi.fn(),
	},
}));
vi.mock('$lib/api/barcode', () => ({ barcode: { items: mocks.matchItems, lookup: mocks.lookup } }));
vi.mock('$lib/api/entities', () => ({ entities: { get: vi.fn(), holdersOf: vi.fn() } }));
vi.mock('$lib/stores/ui.svelte', () => ({ showToast: mocks.toast }));
vi.mock('$lib/search/counts.svelte', () => ({ searchCounts: { refresh: vi.fn() } }));
vi.mock('$app/navigation', () => ({ goto: vi.fn() }));
vi.mock('$app/paths', () => ({ resolve: (p: string) => p }));
vi.mock('$lib/stores/device.svelte', () => ({
	device: { isTouch: true, isMouse: false, isWide: false },
}));
vi.mock('$lib/stores/locations.svelte', () => ({
	locationStore: { pathOf: mocks.pathOf, flatList: [], tree: [] },
}));
vi.mock('$lib/components/state-sheets/LocationPickerSheet.svelte', async () => ({
	default: (await import('./tests/LocationPickerStub.svelte')).default,
}));

import { scanRouter } from '$lib/scan/scanRouter.svelte';
import type { DraftStore } from '$lib/services/quickAddDraftStore';
import { QuickAdd } from '$lib/workflows/quickAdd.svelte';
import QuickAddView from './QuickAddView.svelte';

const EAN = '4006381333931';
const LISTENING = 'Listening: a spare tag, location tag or product barcode fills this form';
const store: DraftStore = {
	load: async () => null,
	save: async () => true,
	clear: async () => {},
	summary: async () => null,
};

let add: QuickAdd;
let stop: (() => void) | undefined;

beforeEach(() => {
	Object.values(mocks).forEach((m) => m.mockReset());
	mocks.pathOf.mockImplementation((id: string) => ({ a: 'Garage', b: 'Attic' })[id]);
	mocks.matchItems.mockResolvedValue({ code: EAN, items: [] });
	mocks.lookup.mockResolvedValue({
		code: EAN,
		status: 'miss',
		product: null,
		cached: false,
		looked_up_at: null,
	});
	add = new QuickAdd(store);
	add.form.setLocation({ id: 'a', path: 'Garage' }, 'lastUsed');
});

afterEach(() => {
	stop?.();
	stop = undefined;
});

describe('Quick-add as a scan task', () => {
	it('shows no Listening line and registers no task until scanning starts (mouse devices)', () => {
		render(QuickAddView, { add });
		expect(screen.queryByText(LISTENING)).toBeNull();
		expect(scanRouter.activeTask).toBeUndefined();
	});

	it('registers as the Adding task for location, entity and barcode codes, with the Listening line', () => {
		stop = add.startScanning();
		render(QuickAddView, { add });
		expect(screen.getByText(LISTENING)).toBeInTheDocument();
		expect(scanRouter.activeTask).toMatchObject({
			label: 'Adding',
			handles: ['location', 'entity', 'barcode', 'asset'],
		});
	});

	it('stops listening when the page closes the task', () => {
		stop = add.startScanning();
		stop();
		stop = undefined;
		expect(scanRouter.activeTask).toBeUndefined();
		expect(add.scanning).toBe(false);
	});

	it('a scanned barcode fills the form through the router', async () => {
		stop = add.startScanning();
		render(QuickAddView, { add });
		await scanRouter.submit(EAN);
		expect(add.form.field('barcode')).toMatchObject({ value: EAN, source: 'scan' });
		expect(mocks.matchItems).toHaveBeenCalled();
	});

	it('keeps listening after Save and Add another, and keeps the location', async () => {
		mocks.quickAdd.mockResolvedValue({ item: { id: 'i1', name: 'Pen', assetId: null } });
		mocks.problems.mockResolvedValue({ problems: [] });
		stop = add.startScanning();
		add.form.type('name', 'Pen');
		await add.save();
		expect(add.phase).toBe('saved');
		expect(scanRouter.activeTask?.label).toBe('Adding');
		add.addAnother();
		expect(scanRouter.activeTask?.label).toBe('Adding');
		expect(add.form.location?.id).toBe('a');
	});

	it('a barcode scanned on the Saved card brings the form back with it, at the same location', async () => {
		mocks.quickAdd.mockResolvedValue({ item: { id: 'i1', name: 'Pen', assetId: null } });
		mocks.problems.mockResolvedValue({ problems: [] });
		stop = add.startScanning();
		add.form.type('name', 'Pen');
		render(QuickAddView, { add });
		await add.save();
		expect(await screen.findByRole('region', { name: 'Item saved' })).toBeInTheDocument();
		await scanRouter.submit(EAN);
		expect(await screen.findByLabelText('Product barcode')).toHaveValue(EAN);
		expect(screen.queryByRole('region', { name: 'Item saved' })).toBeNull();
		expect(add.form.location?.id).toBe('a');
	});
});
