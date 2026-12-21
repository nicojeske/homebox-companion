import { fireEvent, render, screen } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	toast: vi.fn(),
	holdersOf: vi.fn(),
	quickAdd: vi.fn(),
	problems: vi.fn(),
	goto: vi.fn(),
	touch: true,
	printing: { available: true, reason: null as string | null },
	print: vi.fn(),
	reprintLast: vi.fn(),
	lastPrint: null as [number, number][] | null,
	printer: { state: { next_tag_number: 2000 } as { next_tag_number: number } | null },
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
vi.mock('$lib/api/barcode', () => ({ barcode: { items: vi.fn(), lookup: vi.fn() } }));
vi.mock('$lib/api/entities', () => ({ entities: { get: vi.fn(), holdersOf: mocks.holdersOf } }));
vi.mock('$lib/workflows/printerSettings.svelte', () => ({
	printerSettings: {
		ensureLoaded: async () => {},
		reserve: async () => [1281, 1282],
		get printingAvailable() {
			return mocks.printing.available;
		},
		get printDisabledReason() {
			return mocks.printing.reason;
		},
		get state() {
			return mocks.printer.state;
		},
	},
}));
vi.mock('$lib/workflows/tagPrint.svelte', async (orig) => ({
	...(await orig<typeof import('$lib/workflows/tagPrint.svelte')>()),
	tagPrint: {
		print: mocks.print,
		reprintLast: mocks.reprintLast,
		reprintLastAction: () => ({ label: 'Reprint last', run: () => {} }),
		get lastPrint() {
			return mocks.lastPrint;
		},
	},
}));
vi.mock('$lib/stores/ui.svelte', () => ({ showToast: mocks.toast }));
vi.mock('$lib/search/counts.svelte', () => ({ searchCounts: { refresh: vi.fn() } }));
vi.mock('$app/navigation', () => ({ goto: mocks.goto }));
vi.mock('$app/paths', () => ({ resolve: (p: string) => p }));
vi.mock('$lib/stores/device.svelte', () => ({
	device: {
		get isTouch() {
			return mocks.touch;
		},
		get isMouse() {
			return !mocks.touch;
		},
		isWide: false,
	},
}));
vi.mock('$lib/stores/locations.svelte', () => ({
	locationStore: { pathOf: () => 'Garage', flatList: [], tree: [] },
}));
vi.mock('$lib/components/state-sheets/LocationPickerSheet.svelte', async () => ({
	default: (await import('./LocationPickerStub.svelte')).default,
}));

import { scanRouter } from '$lib/scan/scanRouter.svelte';
import type { DraftStore } from '$lib/services/quickAddDraftStore';
import { QuickAdd } from '$lib/workflows/quickAdd.svelte';
import QuickAddView from './QuickAddView.svelte';

const store: DraftStore = {
	load: async () => null,
	save: async () => true,
	clear: async () => {},
	summary: async () => null,
};
const DRILL = { id: 'i1', name: 'Drill', isLocation: false };

let add: QuickAdd;
beforeEach(() => {
	Object.values(mocks).forEach((m) => typeof m === 'function' && 'mockReset' in m && m.mockReset());
	mocks.touch = true;
	mocks.printing.available = true;
	mocks.printing.reason = null;
	mocks.lastPrint = null;
	mocks.print.mockImplementation(async (pairs: Promise<unknown>) => ({
		pairs: await pairs,
		printerName: 'P',
	}));
	mocks.printer.state = { next_tag_number: 2000 };
	mocks.holdersOf.mockImplementation(async (assetId: string) => ({
		assetId,
		holders: assetId === '001-044' ? [DRILL] : [],
	}));
	add = new QuickAdd(store);
	add.form.setLocation({ id: 'a', path: 'Garage' }, 'lastUsed');
});

describe('Print tag beside the Asset tag field', () => {
	it('fills the field with the Printed chip and toasts with Reprint last', async () => {
		render(QuickAddView, { add });
		await fireEvent.click(screen.getByRole('button', { name: /Print tag/ }));
		expect(await screen.findByDisplayValue('001-281')).toBeInTheDocument();
		expect(screen.getAllByTestId('source-chip').map((c) => c.textContent)).toContain('Printed');
		expect(mocks.toast).toHaveBeenCalledWith(
			'Printed 001-281 for this item \u00b7\u00a0spare\u00a0001-282',
			'success',
			expect.anything(),
			{ action: expect.objectContaining({ label: 'Reprint last' }) }
		);
	});

	it('is hidden while the field holds a number and returns once it is cleared', async () => {
		add.form.set('assetTag', '001-045', 'scan');
		render(QuickAddView, { add });
		expect(screen.queryByRole('button', { name: /Print tag/ })).toBeNull();
		add.form.set('assetTag', '', null);
		expect(await screen.findByRole('button', { name: /Print tag/ })).toBeInTheDocument();
	});

	it('shows Reprint last (numbers) after a print and reprints', async () => {
		mocks.lastPrint = [[1281, 1282]];
		mocks.reprintLast.mockResolvedValue(null);
		render(QuickAddView, { add });
		await fireEvent.click(screen.getByRole('button', { name: /Reprint last/ }));
		expect(mocks.reprintLast).toHaveBeenCalled();
	});

	it('is disabled with the reason when printing is not set up', () => {
		mocks.printing.reason = 'Set the Next tag number in Settings \u2192 Printer';
		render(QuickAddView, { add });
		expect(screen.getByRole('button', { name: /Print tag/ })).toBeDisabled();
		expect(screen.getByText(/Set the Next tag number/)).toBeInTheDocument();
	});

	it('is hidden without Web Serial or Web Bluetooth', () => {
		mocks.printing.available = false;
		render(QuickAddView, { add });
		expect(screen.queryByRole('button', { name: /Print tag/ })).toBeNull();
	});
});
