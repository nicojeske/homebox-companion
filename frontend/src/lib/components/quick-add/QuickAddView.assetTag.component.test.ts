import { fireEvent, render, screen } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	toast: vi.fn(),
	holdersOf: vi.fn(),
	quickAdd: vi.fn(),
	problems: vi.fn(),
	goto: vi.fn(),
	touch: true,
	printer: {
		state: { next_tag_number: 2000 } as {
			next_tag_number: number;
			ceiling_warning?: boolean;
		} | null,
	},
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
		get state() {
			return mocks.printer.state;
		},
		readNextTag: async () => mocks.printer.state?.next_tag_number ?? null,
		ensureLoaded: async () => {},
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
	default: (await import('./tests/LocationPickerStub.svelte')).default,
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
	mocks.printer.state = { next_tag_number: 2000 };
	mocks.holdersOf.mockImplementation(async (assetId: string) => ({
		assetId,
		holders: assetId === '001-044' ? [DRILL] : [],
	}));
	add = new QuickAdd(store);
	add.form.setLocation({ id: 'a', path: 'Garage' }, 'lastUsed');
});

describe('Asset tag field (touch)', () => {
	it('takes a typed tag number, checked like a scan, and Remove tag takes it off', async () => {
		render(QuickAddView, { add });
		const input = screen.getByLabelText('Asset tag') as HTMLInputElement;
		expect(screen.queryByRole('button', { name: 'Remove tag' })).toBeNull();

		await fireEvent.input(input, { target: { value: '1045' } });
		await fireEvent.blur(input);
		await vi.waitFor(() => expect(input.value).toBe('001-045'));

		await fireEvent.click(screen.getByRole('button', { name: 'Remove tag' }));
		await vi.waitFor(() => expect(input.value).toBe(''));
		expect(add.form.field('assetTag').value).toBe('');
	});

	it('makes Save wait for a typed tag that is still being checked', async () => {
		let answer = () => {};
		mocks.holdersOf.mockImplementation(
			(assetId: string) =>
				new Promise((resolve) => (answer = () => resolve({ assetId, holders: [] })))
		);
		render(QuickAddView, { add });

		void add.assetTag.typed('1045');
		const settled = add.form.whenTagsSettled(1000).then(() => add.form.field('assetTag').value);
		answer();

		expect(await settled).toBe('001-045');
	});

	it('Save keeps a typed tag when the tap leaves the field focused (no blur on a phone)', async () => {
		mocks.quickAdd.mockResolvedValue({ item: { id: 'n1', name: 'Saw', assetId: '001-045' } });
		mocks.problems.mockResolvedValue({ problems: [] });
		render(QuickAddView, { add });
		add.form.type('name', 'Saw');
		await fireEvent.input(screen.getByLabelText('Asset tag'), { target: { value: '1045' } });
		await fireEvent.touchEnd(screen.getByRole('button', { name: 'Save' }));
		await vi.waitFor(() => expect(mocks.quickAdd).toHaveBeenCalled());
		expect(mocks.quickAdd.mock.calls[0][0]).toMatchObject({ assetId: '001-045' });
	});

	it('a scan takes the field over from a half-typed number', async () => {
		const stop = add.startScanning();
		render(QuickAddView, { add });
		const input = screen.getByLabelText('Asset tag') as HTMLInputElement;
		await fireEvent.input(input, { target: { value: '10' } });
		await scanRouter.submit('001-045');
		await vi.waitFor(() => expect(input.value).toBe('001-045'));
		await add.assetTag.commitTyped();
		expect(add.form.field('assetTag').value).toBe('001-045');
		stop();
	});

	it('without the ceiling an automatic number on the Saved card is no tag', async () => {
		mocks.printer.state = { next_tag_number: 2000, ceiling_warning: true };
		mocks.quickAdd.mockResolvedValue({ item: { id: 'n1', name: 'Saw', assetId: '000-108' } });
		mocks.problems.mockResolvedValue({ problems: [] });
		add.form.type('name', 'Saw');
		await add.save();
		expect(add.saved?.assetId).toBeNull();
	});

	it('asks for a scan or a typed tag', () => {
		render(QuickAddView, { add });
		const input = screen.getByLabelText('Asset tag');
		expect(input).not.toHaveAttribute('readonly');
		expect(input).toHaveAttribute('placeholder', 'Scan or type a tag');
	});

	it('a scanned spare tag shows in the field with the Scan chip', async () => {
		const stop = add.startScanning();
		render(QuickAddView, { add });
		await scanRouter.submit('001-045');
		expect(await screen.findByDisplayValue('001-045')).toBeInTheDocument();
		expect(screen.getAllByTestId('source-chip').map((c) => c.textContent)).toContain('Scan');
		stop();
	});

	it('a held tag shows the block; Move tag here shows the move and Save sends it', async () => {
		mocks.quickAdd.mockResolvedValue({ item: { id: 'n1', name: 'Saw', assetId: '001-044' } });
		mocks.problems.mockResolvedValue({ problems: [] });
		const stop = add.startScanning();
		render(QuickAddView, { add });
		add.form.type('name', 'Saw');
		await scanRouter.submit('001-044');
		expect(await screen.findByText('Drill')).toBeInTheDocument();
		expect(screen.getByText(/Already on/)).toBeInTheDocument();
		expect(screen.getByRole('button', { name: 'Open that item' })).toBeInTheDocument();
		expect(screen.getByLabelText('Asset tag')).toHaveValue('');

		await fireEvent.click(screen.getByRole('button', { name: 'Move tag here' }));
		expect(screen.getByLabelText('Asset tag')).toHaveValue('001-044');
		expect(screen.getByText(/moves from/)).toHaveTextContent('moves from Drill on save');

		await add.save();
		expect(mocks.quickAdd).toHaveBeenCalledWith(
			expect.objectContaining({ assetId: '001-044', moveTagFrom: 'i1' }),
			undefined
		);
		stop();
	});

	it('Open that location opens the location page when a location holds the tag', async () => {
		mocks.holdersOf.mockResolvedValue({
			assetId: '001-044',
			holders: [{ id: 'shelf-1', name: 'Shelf', isLocation: true }],
		});
		render(QuickAddView, { add });
		await add.assetTag.enter('001-044');
		await fireEvent.click(await screen.findByRole('button', { name: 'Open that location' }));
		expect(mocks.goto).toHaveBeenCalledWith('/locations/shelf-1');
	});

	it('a refused number shows the refusal and leaves the field unchanged', async () => {
		const stop = add.startScanning();
		render(QuickAddView, { add });
		await scanRouter.submit('001-045');
		await scanRouter.submit('999-100');
		expect(await screen.findByRole('alert')).toHaveTextContent('automatic asset ID');
		expect(screen.getByLabelText('Asset tag')).toHaveValue('001-045');
		stop();
	});
});

describe('Asset tag field (mouse)', () => {
	beforeEach(() => {
		mocks.touch = false;
	});

	it('is a text field; a typed spare number goes in on Enter', async () => {
		render(QuickAddView, { add });
		const input = screen.getByLabelText('Asset tag');
		expect(input).not.toHaveAttribute('readonly');
		await fireEvent.input(input, { target: { value: '001-046' } });
		await fireEvent.keyDown(input, { key: 'Enter' });
		expect(await screen.findAllByText('Scan')).not.toHaveLength(0);
		expect(add.form.field('assetTag')).toMatchObject({ value: '001-046', source: 'scan' });
	});

	it('a typed held number shows the block with Move tag here', async () => {
		render(QuickAddView, { add });
		const input = screen.getByLabelText('Asset tag');
		await fireEvent.input(input, { target: { value: '001-044' } });
		await fireEvent.blur(input);
		expect(await screen.findByRole('button', { name: 'Move tag here' })).toBeInTheDocument();
	});

	it('a typed number at or above the Next tag number is refused and the field reverts', async () => {
		render(QuickAddView, { add });
		const input = screen.getByLabelText('Asset tag');
		await fireEvent.input(input, { target: { value: '002-000' } });
		await fireEvent.blur(input);
		expect(await screen.findByRole('alert')).toHaveTextContent('No tag 002-000 has been printed');
		expect(add.form.field('assetTag').value).toBe('');
		await vi.waitFor(() => expect(input).toHaveValue(''));
	});
});
