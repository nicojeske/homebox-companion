import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	detect: vi.fn(),
	correct: vi.fn(),
	quickAdd: vi.fn(),
	problems: vi.fn(),
	likelyDuplicates: vi.fn(),
	upload: vi.fn(),
	get: vi.fn(),
	fromDraft: vi.fn(),
	addQuantity: vi.fn(),
	undoState: vi.fn(),
	goto: vi.fn(),
	toast: vi.fn(),
	pathOf: vi.fn(),
	matchItems: vi.fn(),
	lookup: vi.fn(),
	touch: false,
	wide: false,
}));
vi.mock('$lib/api/items', () => ({
	items: {
		quickAdd: mocks.quickAdd,
		problems: mocks.problems,
		likelyDuplicates: mocks.likelyDuplicates,
		uploadAttachment: mocks.upload,
		get: mocks.get,
		fromDraft: mocks.fromDraft,
		addQuantity: mocks.addQuantity,
		undoState: mocks.undoState,
	},
}));
vi.mock('$lib/api/vision', () => ({ vision: { detect: mocks.detect, correct: mocks.correct } }));
vi.mock('$lib/api/barcode', () => ({
	barcode: { items: mocks.matchItems, lookup: mocks.lookup },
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
		get isWide() {
			return mocks.wide;
		},
	},
}));
vi.mock('$lib/stores/locations.svelte', () => ({
	locationStore: { pathOf: mocks.pathOf, flatList: [], tree: [] },
}));
vi.mock('$lib/components/state-sheets/LocationPickerSheet.svelte', async () => ({
	default: (await import('./tests/LocationPickerStub.svelte')).default,
}));

import { QuickAdd } from '$lib/workflows/quickAdd.svelte';
import type { DraftStore, StoredDraft } from '$lib/services/quickAddDraftStore';
import { FIELD_LABEL, FIELD_LINE } from '$lib/components/partStyles';
import QuickAddView from './QuickAddView.svelte';

const EAN = '4006381333931';
const HIT = (over: Record<string, unknown> = {}) => ({
	code: EAN,
	status: 'hit',
	product: {
		title: 'Stabilo Point 88',
		brand: 'STABILO',
		image_url: 'https://img.example/pen.jpg',
		category: 'Pens',
		model: '88/57',
		description: null,
	},
	cached: true,
	looked_up_at: '2026-12-21T10:00:00Z',
	...over,
});

let add: QuickAdd;
let stopWatching: () => void = () => {};

/** An in-memory draft store; `draft` is what is "on the device". */
function memoryStore(draft: StoredDraft | null = null) {
	const state = { draft };
	const store: DraftStore = {
		load: async () => state.draft,
		save: async (d) => ((state.draft = d), true),
		clear: async () => void (state.draft = null),
		summary: async () => null,
	};
	return { state, store };
}

function setup(prefill = true, store: DraftStore = memoryStore().store) {
	add = new QuickAdd(store);
	const stopDraft = add.watchDraft();
	const stopAi = add.watchAi();
	stopWatching = () => {
		stopDraft();
		stopAi();
	};
	if (prefill) add.form.setLocation({ id: 'a', path: 'Garage › Shelf A' }, 'lastUsed');
	return render(QuickAddView, { add });
}

const saveButton = () => screen.getByRole('button', { name: 'Save' });

afterEach(() => stopWatching());

beforeEach(() => {
	Object.values(mocks).forEach((m) => typeof m === 'function' && 'mockReset' in m && m.mockReset());
	mocks.touch = false;
	mocks.wide = false;
	URL.createObjectURL = vi.fn(() => 'blob:x');
	URL.revokeObjectURL = vi.fn();
	mocks.pathOf.mockImplementation((id: string) => ({ a: 'Garage › Shelf A', b: 'Attic' })[id]);
	localStorage.clear();
	mocks.likelyDuplicates.mockResolvedValue({ candidates: [] });
	mocks.matchItems.mockResolvedValue({ code: EAN, items: [] });
	mocks.lookup.mockResolvedValue(HIT());
});

describe('QuickAddView: the form', () => {
	it('disables Save and says what is missing, red only once something is entered', async () => {
		setup(false);
		expect(saveButton()).toBeDisabled();
		const note = screen.getByText('Name and location needed');
		expect(note).toHaveClass('text-ink-faded');
		expect(note).not.toHaveClass('text-late-red');
		await fireEvent.input(screen.getByLabelText('Description'), { target: { value: 'red' } });
		expect(screen.getByText('Name and location needed')).toHaveClass('text-late-red');
	});

	it('while the AI reads, offers "Save without AI" and keeps the missing text neutral', async () => {
		mocks.detect.mockImplementation(() => new Promise(() => {}));
		mocks.touch = true;
		setup(false);
		add.photos.add([jpeg('a.jpg')]);
		const button = await screen.findByRole('button', { name: 'Save without AI' });
		if (mocks.touch) screen.getByRole('button', { name: 'Photograph next without AI' });
		expect(button).not.toHaveClass('btn-primary');
		expect(screen.getByText('Name and location needed')).toHaveClass('text-ink-faded');
		add.ai.cancel();
		await waitFor(() => expect(saveButton()).toBeInTheDocument());
		expect(screen.getByText('Name and location needed')).toHaveClass('text-late-red');
		expect(screen.getByRole('button', { name: 'Read the photos' })).toBeInTheDocument();
	});

	it('Clear empties the form in one tap, keeps the location, and Undo brings it all back', async () => {
		mocks.detect.mockResolvedValue({ items: [], message: '', compressed_images: [] });
		setup();
		add.photos.add([jpeg('a.jpg')]);
		add.form.type('name', 'Drill');
		await fireEvent.click(await screen.findByRole('button', { name: 'Clear' }));
		expect(add.form.field('name').value).toBe('');
		expect(add.photos.items).toHaveLength(0);
		expect(add.form.location?.id).toBe('a');
		const [message, , , options] = mocks.toast.mock.calls.find((c) => c[0] === 'Cleared')!;
		expect(message).toBe('Cleared');
		const runs = mocks.detect.mock.calls.length;
		options.action.run();
		await waitFor(() => expect(add.photos.items).toHaveLength(1));
		expect(add.form.field('name').value).toBe('Drill');
		expect(mocks.detect).toHaveBeenCalledTimes(runs);
	});

	it('× on a photo offers Undo, which puts it back in its place, without an AI run', async () => {
		mocks.detect.mockResolvedValue({ items: [], message: '', compressed_images: [] });
		setup();
		add.photos.add([jpeg('a.jpg'), jpeg('b.jpg')]);
		await waitFor(() => expect(add.ai.status).toBe('nothing'));
		add.photos.enlarge();
		await fireEvent.click(await screen.findByRole('button', { name: 'Remove photo 1 (a.jpg)' }));
		const [, , , options] = mocks.toast.mock.calls.find((c) => c[0] === 'Photo removed')!;
		options.action.run();
		await waitFor(() =>
			expect(add.photos.items.map((p) => p.file.name)).toEqual(['a.jpg', 'b.jpg'])
		);
		expect(add.photos.readSnapshot()).toEqual([true, true]);
		expect(mocks.detect).toHaveBeenCalledTimes(1);
	});

	it('"Not this product" takes back the barcode and what the lookup filled', async () => {
		setup();
		add.barcode.replace(EAN, 'scan');
		await screen.findByRole('button', { name: 'Not this product' });
		expect(add.form.field('model').value).toBe('88/57');
		expect(screen.getByLabelText('Model').closest('details')).toHaveAttribute('open');
		add.form.type('manufacturer', 'mine');
		await fireEvent.click(screen.getByRole('button', { name: 'Not this product' }));
		expect(add.form.field('barcode').value).toBe('');
		expect(add.form.field('name').value).toBe('');
		expect(add.form.field('model').value).toBe('');
		expect(add.form.field('manufacturer').value).toBe('mine');
		expect(add.form.lookup).toBeNull();
	});

	it('lets a suggestion pill wrap, and scrolls "Tell the AI" into view as it opens', async () => {
		const scroll = vi.fn();
		Element.prototype.scrollIntoView = scroll;
		mocks.detect.mockResolvedValue({ items: [], message: '', compressed_images: [] });
		setup();
		add.form.type('name', 'Kettle');
		add.form.fill('name', 'Kettle Bosch Glass 1.7L', 'ai');
		const value = await screen.findByTitle('Kettle Bosch Glass 1.7L');
		expect(value).not.toHaveClass('truncate');
		add.photos.add([jpeg('a.jpg')]);
		await fireEvent.click(await screen.findByRole('button', { name: 'Tell the AI…' }));
		await waitFor(() => expect(scroll).toHaveBeenCalledWith({ block: 'nearest' }));
		delete (Element.prototype as Partial<Element>).scrollIntoView;
	});

	it('shows a placeholder in the empty Name, which is one growing line', () => {
		setup();
		const name = screen.getByLabelText('Name');
		expect(name).toHaveAttribute('placeholder', 'What is it?');
		expect(name.tagName).toBe('TEXTAREA');
		expect(name).toHaveAttribute('rows', '1');
		expect(name).toHaveAttribute('maxlength', '255');
	});

	it('never takes a line break into the Name', async () => {
		setup();
		const name = screen.getByLabelText('Name') as HTMLTextAreaElement;
		// `fireEvent` answers false when the default action was prevented.
		expect(await fireEvent.keyDown(name, { key: 'Enter' })).toBe(false);
		expect(await fireEvent.keyDown(name, { key: 'Enter', shiftKey: true })).toBe(false);
		await fireEvent.input(name, { target: { value: 'Bosch\nDrill' } });
		expect(name).toHaveValue('Bosch Drill');
		// A pasted break over a space leaves the value as it was: the box must still follow.
		await fireEvent.input(name, { target: { value: 'Bosch\nDrill' } });
		expect(name).toHaveValue('Bosch Drill');
	});

	it('saves on Ctrl+Enter from inside the Name', async () => {
		mocks.quickAdd.mockRejectedValue(new Error('no'));
		setup();
		const name = screen.getByLabelText('Name');
		await fireEvent.input(name, { target: { value: 'Kabel' } });
		await fireEvent.keyDown(name, { key: 'Enter', ctrlKey: true });
		await vi.waitFor(() => expect(mocks.quickAdd).toHaveBeenCalledTimes(1));
	});

	it('enables Save once Name and Location are set, and says the draft is kept', async () => {
		setup();
		expect(screen.getByText('Name needed')).toBeInTheDocument();
		await fireEvent.input(screen.getByLabelText('Name'), { target: { value: 'Drill' } });
		expect(saveButton()).toBeEnabled();
		expect(screen.getByText('Saving draft…')).toBeInTheDocument();
		await add.flushDraft();
		expect(await screen.findByText('Draft saved on this device')).toBeInTheDocument();
	});

	it('shows the location path with its Last used chip, and a typed field has no chip', async () => {
		setup();
		expect(screen.getByRole('button', { name: /Garage › Shelf A/ })).toBeInTheDocument();
		expect(screen.getByText('Last used')).toBeInTheDocument();
		await fireEvent.input(screen.getByLabelText('Name'), { target: { value: 'Drill' } });
		expect(screen.getAllByTestId('source-chip')).toHaveLength(1);
	});

	it('picking a location in the sheet sets it with no chip', async () => {
		setup(false);
		await fireEvent.click(screen.getByRole('button', { name: /Choose a location/ }));
		await fireEvent.click(screen.getByRole('button', { name: 'Pick Attic' }));
		expect(screen.getByRole('button', { name: /Attic/ })).toBeInTheDocument();
		expect(screen.queryByTestId('source-chip')).toBeNull();
	});

	it('offers "or scan a location tag" on touch only', () => {
		mocks.touch = true;
		const { unmount } = setup();
		expect(screen.getByText('or scan a location tag')).toBeInTheDocument();
		unmount();
		mocks.touch = false;
		setup();
		expect(screen.queryByText('or scan a location tag')).toBeNull();
	});

	it('starts quantity at 1', () => {
		setup();
		expect(screen.getByLabelText('Quantity')).toHaveValue('1');
	});

	it('the More fold names the filled folded fields when closed', async () => {
		setup();
		const fold = screen.getByText('More').closest('details')!;
		expect(fold).not.toHaveAttribute('open');
		fold.setAttribute('open', '');
		await fireEvent.input(screen.getByLabelText('Model'), { target: { value: 'GSB 18' } });
		await fireEvent.input(screen.getByLabelText('Serial'), { target: { value: 'S1' } });
		expect(screen.getByText('More · Model, Serial')).toBeInTheDocument();
		for (const label of [
			'Manufacturer',
			'Model',
			'Serial',
			'Price',
			'Purchased from',
			'Notes',
			'Product barcode',
		]) {
			expect(within(fold).getByLabelText(label)).toBeInTheDocument();
		}
	});

	it('shows a dashed AI pill for a different answer, and use puts it in the field', async () => {
		setup();
		await fireEvent.input(screen.getByLabelText('Name'), { target: { value: 'Drill' } });
		add.form.fill('name', 'Bosch drill', 'ai');
		await fireEvent.click(await screen.findByRole('button', { name: /Use AI value for Name/ }));
		expect(screen.getByLabelText('Name')).toHaveValue('Bosch drill');
	});
});

describe('QuickAddView: saving', () => {
	async function fillAndSave() {
		await fireEvent.input(screen.getByLabelText('Name'), { target: { value: 'Kabel' } });
		await fireEvent.click(saveButton());
	}

	it('saves with all typed fields and shows the confirmation card', async () => {
		mocks.quickAdd.mockResolvedValue({
			item: { id: 'i1', name: 'Kabel', assetId: '000-007' },
			movedFrom: null,
		});
		mocks.problems.mockResolvedValue({ problems: ['no_photo', 'not_tagged', 'vague_name'] });
		setup();
		await fireEvent.input(screen.getByLabelText('Quantity'), { target: { value: '2' } });
		await fireEvent.input(screen.getByLabelText('Description'), { target: { value: 'USB-C' } });
		await fillAndSave();

		expect(mocks.quickAdd).toHaveBeenCalledWith(
			{ name: 'Kabel', locationId: 'a', quantity: 2, tagIds: [], description: 'USB-C' },
			undefined
		);
		const card = await screen.findByRole('region', { name: 'Item saved' });
		expect(within(card).getByText('Kabel')).toBeInTheDocument();
		expect(within(card).getByText('Garage › Shelf A')).toBeInTheDocument();
		expect(within(card).getByText('000-007')).toBeInTheDocument();
		expect(within(card).getByText(/No photo/)).toBeInTheDocument();
		expect(within(card).getByRole('button', { name: /Not tagged/ })).toBeInTheDocument();
		expect(within(card).getByText('Vague name')).toBeInTheDocument();
		expect(
			within(card).getByText(/Fix later in Cleanup, or now from the item page/)
		).toBeInTheDocument();
		expect(screen.queryByLabelText('Name')).toBeNull();
	});

	it('names the catch-all location in its hint', async () => {
		mocks.quickAdd.mockResolvedValue({
			item: { id: 'i1', name: 'Bosch drill 18V', assetId: '000-007' },
			movedFrom: null,
		});
		mocks.problems.mockResolvedValue({
			problems: ['catch_all'],
			catchAll: { id: 'a', name: 'Garage misc' },
		});
		setup();
		await fillAndSave();

		const card = await screen.findByRole('region', { name: 'Item saved' });
		expect(
			await within(card).findByText('In a catch-all location: Garage misc')
		).toBeInTheDocument();
	});

	it('Open item goes to the item page', async () => {
		mocks.quickAdd.mockResolvedValue({
			item: { id: 'i1', name: 'Kabel', assetId: null },
			movedFrom: null,
		});
		mocks.problems.mockResolvedValue({ problems: [] });
		setup();
		await fillAndSave();
		await fireEvent.click(await screen.findByRole('button', { name: 'Open item' }));
		expect(mocks.goto).toHaveBeenCalledWith('/items/i1');
	});

	it('says nothing about fixing when there are no hints', async () => {
		mocks.quickAdd.mockResolvedValue({
			item: { id: 'i1', name: 'Bosch drill', assetId: '001-001' },
			movedFrom: null,
		});
		mocks.problems.mockResolvedValue({ problems: [] });
		setup();
		await fillAndSave();
		await screen.findByRole('region', { name: 'Item saved' });
		expect(screen.queryByText(/Fix later in Cleanup/)).toBeNull();
	});

	it('Add another brings back an empty form with the location as Last used', async () => {
		mocks.quickAdd.mockResolvedValue({
			item: { id: 'i1', name: 'Kabel', assetId: null },
			movedFrom: null,
		});
		mocks.problems.mockResolvedValue({ problems: [] });
		setup();
		await fillAndSave();
		await fireEvent.click(await screen.findByRole('button', { name: 'Add another' }));
		expect(screen.getByLabelText('Name')).toHaveValue('');
		expect(screen.getByRole('button', { name: /Garage › Shelf A/ })).toBeInTheDocument();
		expect(screen.getByText('Last used')).toBeInTheDocument();
	});

	it('a failed save shows the error in the save bar and keeps the form', async () => {
		mocks.quickAdd.mockRejectedValue(new Error('Homebox said no'));
		setup();
		await fillAndSave();
		const alert = await screen.findByRole('alert');
		expect(alert).toHaveTextContent('Homebox said no');
		expect(alert).toHaveClass('text-late-red');
		expect(screen.getByLabelText('Name')).toHaveValue('Kabel');
		expect(saveButton()).toBeEnabled();
	});

	it('Ctrl+Enter saves', async () => {
		mocks.quickAdd.mockResolvedValue({
			item: { id: 'i1', name: 'Kabel', assetId: null },
			movedFrom: null,
		});
		mocks.problems.mockResolvedValue({ problems: [] });
		setup();
		await fireEvent.input(screen.getByLabelText('Name'), { target: { value: 'Kabel' } });
		await fireEvent.keyDown(window, { key: 'Enter', ctrlKey: true });
		await vi.waitFor(() => expect(mocks.quickAdd).toHaveBeenCalledTimes(1));
	});

	it('Ctrl+Enter does nothing while Name is missing', async () => {
		setup();
		await fireEvent.keyDown(window, { key: 'Enter', ctrlKey: true });
		expect(mocks.quickAdd).not.toHaveBeenCalled();
	});
});

describe('QuickAddView: the duplicate sheet', () => {
	const drill = {
		id: 'old',
		name: 'Bosch Drill',
		assetId: null,
		quantity: 1,
		thumbnailId: null,
		path: [{ id: 'g', name: 'Garage' }],
		state: { status: 'home', loan: null },
		reasons: ['name'],
	};

	async function saveDrill() {
		mocks.likelyDuplicates.mockResolvedValue({ candidates: [drill] });
		setup();
		await fireEvent.input(screen.getByLabelText('Name'), { target: { value: 'Bosch drill' } });
		await fireEvent.click(saveButton());
		await screen.findByText('You may already have this');
	}

	it('opens on Save with a similar name and writes nothing yet', async () => {
		await saveDrill();
		expect(screen.getByText('Similar name')).toBeInTheDocument();
		expect(mocks.quickAdd).not.toHaveBeenCalled();
	});

	it("It's a different item saves the item", async () => {
		mocks.quickAdd.mockResolvedValue({
			item: { id: 'i1', name: 'Bosch drill', assetId: null },
			movedFrom: null,
		});
		mocks.problems.mockResolvedValue({ problems: [] });
		await saveDrill();
		await fireEvent.click(screen.getByRole('button', { name: "It's a different item" }));
		expect(await screen.findByRole('region', { name: 'Item saved' })).toBeInTheDocument();
		expect(screen.queryByText('You may already have this')).toBeNull();
	});

	it('Open it opens the existing item at once and keeps the draft, the sheet closed', async () => {
		await saveDrill();
		await fireEvent.click(screen.getByRole('button', { name: 'Open it' }));
		expect(mocks.goto).toHaveBeenCalledWith('/items/old');
		expect(screen.queryByRole('alertdialog')).toBeNull();
		expect(add.form.field('name').value).toBe('Bosch drill');
		expect(add.asking).toBe(false);
		expect(screen.queryByText('You may already have this')).toBeNull();
	});
});

describe('QuickAddView: Update this item', () => {
	const existing = {
		id: 'old',
		name: 'Bosch Drill',
		assetId: '1000-005',
		manufacturer: null,
		modelNumber: null,
		serialNumber: null,
		purchasePrice: null,
		purchaseFrom: null,
		description: null,
		notes: null,
		parent: { id: 'g', name: 'Garage' },
		fields: [],
		attachments: [],
		state: { status: 'home', loan: null },
	};
	const drill = {
		id: 'old',
		name: 'Bosch Drill',
		assetId: null,
		quantity: 1,
		thumbnailId: null,
		path: [{ id: 'g', name: 'Garage' }],
		state: { status: 'home', loan: null },
		reasons: ['name'],
	};

	async function openChecklist(serial = 'S-1') {
		mocks.likelyDuplicates.mockResolvedValue({ candidates: [drill] });
		mocks.get.mockResolvedValue(existing);
		setup();
		await fireEvent.input(screen.getByLabelText('Name'), { target: { value: 'Bosch drill' } });
		add.form.set('serial', serial, null);
		await fireEvent.click(saveButton());
		await screen.findByText('You may already have this');
		await fireEvent.click(screen.getByRole('button', { name: 'Update this item' }));
	}

	it('shows the ticked checklist and Update and open writes it, opens the item and clears the draft', async () => {
		mocks.fromDraft.mockResolvedValue({ message: 'Updated from your draft', undo: {}, state: {} });
		await openChecklist();
		expect(await screen.findByLabelText('Fill Serial')).toBeChecked();
		expect(screen.getByLabelText('Move it to Garage › Shelf A')).toBeChecked();

		await fireEvent.click(screen.getByLabelText('Move it to Garage › Shelf A'));
		await fireEvent.click(screen.getByRole('button', { name: 'Update and open' }));

		await vi.waitFor(() => expect(mocks.goto).toHaveBeenCalledWith('/items/old'));
		expect(mocks.fromDraft).toHaveBeenCalledWith(
			'old',
			{ values: { serialNumber: 'S-1' } },
			undefined
		);
		expect(add.form.field('name').value).toBe('');
	});

	it('Open it in the checklist opens the item and keeps the draft, both sheets closed', async () => {
		await openChecklist();
		await fireEvent.click(await screen.findByRole('button', { name: 'Open it' }));
		expect(mocks.goto).toHaveBeenCalledWith('/items/old');
		expect(mocks.fromDraft).not.toHaveBeenCalled();
		expect(add.form.field('serial').value).toBe('S-1');
		expect(add.asking).toBe(false);
		expect(screen.queryByRole('dialog')).toBeNull();
	});

	it('a refused write shows its message and keeps the draft', async () => {
		mocks.fromDraft.mockRejectedValue(new Error('Asset ID is held'));
		await openChecklist();
		await fireEvent.click(await screen.findByRole('button', { name: 'Update and open' }));
		expect(await screen.findByRole('alert')).toHaveTextContent('Asset ID is held');
		expect(mocks.goto).not.toHaveBeenCalled();
		expect(add.form.field('name').value).toBe('Bosch drill');
	});

	it('with nothing to tick it opens the item and keeps the draft', async () => {
		mocks.likelyDuplicates.mockResolvedValue({ candidates: [drill] });
		mocks.get.mockResolvedValue({ ...existing, parent: { id: 'a', name: 'Shelf A' } });
		setup();
		await fireEvent.input(screen.getByLabelText('Name'), { target: { value: 'Bosch drill' } });
		await fireEvent.click(saveButton());
		await screen.findByText('You may already have this');
		await fireEvent.click(screen.getByRole('button', { name: 'Update this item' }));
		await vi.waitFor(() => expect(mocks.goto).toHaveBeenCalledWith('/items/old'));
		expect(screen.queryByRole('alertdialog')).toBeNull();
		expect(add.form.field('name').value).toBe('Bosch drill');
		expect(add.asking).toBe(false);
	});

	it('closing the sheet while the item is still read opens no checklist later', async () => {
		let read: (item: unknown) => void = () => {};
		mocks.likelyDuplicates.mockResolvedValue({ candidates: [drill] });
		mocks.get.mockReturnValue(new Promise((resolve) => (read = resolve)));
		setup();
		await fireEvent.input(screen.getByLabelText('Name'), { target: { value: 'Bosch drill' } });
		await fireEvent.click(saveButton());
		await fireEvent.click(await screen.findByRole('button', { name: 'Update this item' }));
		await fireEvent.click(screen.getByRole('button', { name: 'Open it' }));
		read(existing);
		await new Promise((r) => setTimeout(r, 0));
		expect(add.asking).toBe(false);
		expect(screen.queryByRole('dialog')).toBeNull();
	});
});

describe('QuickAddView: One more of these', () => {
	const pens = {
		id: 'pens',
		name: 'Stabilo pens',
		assetId: null,
		quantity: 2,
		thumbnailId: null,
		path: [{ id: 'g', name: 'Garage' }],
		state: { status: 'home', loan: null },
		reasons: ['barcode'],
	};
	const oneMore = () => screen.queryByRole('button', { name: 'One more of these' });
	const update = () => screen.getByRole('button', { name: 'Update this item' });

	/** Save with a filled name: the check answers with `found`. */
	async function ask(found: Record<string, unknown>, fill: () => unknown = () => {}) {
		mocks.likelyDuplicates.mockResolvedValue({ candidates: [found] });
		setup();
		await fireEvent.input(screen.getByLabelText('Name'), { target: { value: 'Pens' } });
		await fill();
		await fireEvent.click(saveButton());
		await screen.findByText('You may already have this');
	}

	beforeEach(() => {
		mocks.addQuantity.mockResolvedValue({
			message: 'Now 3 of Stabilo pens',
			undo: { before: {}, after: {} },
			state: {},
		});
	});

	it('is the main button on a barcode match, and one tap adds 1 and clears the form', async () => {
		await ask(pens);
		expect(oneMore()).toHaveClass('bg-brass-fill');
		expect(update()).not.toHaveClass('bg-brass-fill');

		await fireEvent.click(oneMore()!);

		await vi.waitFor(() => expect(add.form.field('name').value).toBe(''));
		expect(mocks.addQuantity).toHaveBeenCalledExactlyOnceWith('pens', 1);
		expect(add.form.location?.id).toBe('a');
		expect(add.duplicates).toEqual([]);
		expect(mocks.quickAdd).not.toHaveBeenCalled();
		expect(mocks.goto).not.toHaveBeenCalled();
		const [message, , , options] = mocks.toast.mock.calls.at(-1)!;
		expect(message).toBe('Now 3 of Stabilo pens');
		await options.action.run();
		expect(mocks.undoState).toHaveBeenCalledWith('pens', { before: {}, after: {} });
	});

	it('is offered on the barcode lookup match, with its quantity', async () => {
		mocks.matchItems.mockResolvedValue({
			code: EAN,
			items: [{ ...pens, quantity: 4, archived: false }],
		});
		setup();
		await add.barcode.run(EAN);
		expect(await screen.findByText('4 pcs')).toBeInTheDocument();
		expect(oneMore()).toBeInTheDocument();
	});

	it.each([
		['a name or serial match', { reasons: ['serial', 'name'] }],
		['a gone item', { state: { status: 'gone', loan: null } }],
	])('is not offered for %s, where Update this item is filled', async (_, over) => {
		await ask({ ...pens, ...over });
		expect(oneMore()).toBeNull();
		expect(update()).toHaveClass('bg-brass-fill');
	});

	it.each([
		['a photo', () => choose([jpeg('a.jpg')])],
		['an asset tag', () => add.form.set('assetTag', '000-101', null)],
	])('with %s Update this item is filled and One more asks first', async (_, fill) => {
		await ask(pens, fill);
		expect(update()).toHaveClass('bg-brass-fill');
		expect(oneMore()).not.toHaveClass('bg-brass-fill');

		await fireEvent.click(oneMore()!);
		expect(mocks.addQuantity).not.toHaveBeenCalled();
		await fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
		expect(add.form.field('name').value).toBe('Pens');

		await fireEvent.click(oneMore()!);
		await fireEvent.click(await screen.findByRole('button', { name: 'Add one and discard' }));
		await vi.waitFor(() => expect(add.form.field('name').value).toBe(''));
		expect(mocks.addQuantity).toHaveBeenCalledExactlyOnceWith('pens', 1);
		expect(add.photos.items).toEqual([]);
	});

	it('a refused write keeps the draft and the sheet and says why', async () => {
		mocks.addQuantity.mockRejectedValue(new Error('Stabilo pens is gone'));
		await ask(pens);
		await fireEvent.click(oneMore()!);
		await vi.waitFor(() =>
			expect(mocks.toast).toHaveBeenCalledWith('Stabilo pens is gone', 'error')
		);
		expect(add.form.field('name').value).toBe('Pens');
		expect(add.duplicates).toHaveLength(1);
	});

	it('while the write runs the sheet stays and nothing else can be chosen', async () => {
		let done: (value: unknown) => void = () => {};
		mocks.addQuantity.mockReturnValue(new Promise((resolve) => (done = resolve)));
		await ask(pens);
		await fireEvent.click(oneMore()!);
		for (const name of ["It's a different item", 'Open it', 'Update this item'])
			expect(screen.getByRole('button', { name })).toBeDisabled();

		await fireEvent.keyDown(window, { key: 'Escape' });
		for (const close of screen.getAllByRole('button', { name: 'Close' }))
			await fireEvent.click(close);
		expect(screen.getByText('You may already have this')).toBeInTheDocument();
		expect(add.duplicates).toHaveLength(1);

		expect(mocks.quickAdd).not.toHaveBeenCalled();
		done({ message: 'Now 3 of Stabilo pens', undo: {}, state: {} });
		await vi.waitFor(() => expect(add.form.field('name').value).toBe(''));
		expect(screen.queryByText('You may already have this')).toBeNull();
	});

	it('Esc on the question about dropping the photo leaves the sheet open', async () => {
		await ask(pens, () => choose([jpeg('a.jpg')]));
		await fireEvent.click(oneMore()!);
		await screen.findByRole('alertdialog');
		await fireEvent.keyDown(document.body, { key: 'Escape' });
		expect(screen.queryByRole('alertdialog')).toBeNull();
		expect(screen.getByText('You may already have this')).toBeInTheDocument();
	});
});

const jpeg = (name: string) => new File(['x'], name, { type: 'image/jpeg' });

/** Choose files with the photo column's add control (Gallery on touch, the file picker on mouse). */
async function choose(files: File[]) {
	const input = screen.getByTestId('photo-column').querySelector('input[type=file][multiple]')!;
	await fireEvent.change(input, { target: { files } });
}

function saveOk() {
	mocks.quickAdd.mockResolvedValue({
		item: { id: 'i1', name: 'Kabel', assetId: null },
		movedFrom: null,
	});
	mocks.problems.mockResolvedValue({ problems: [] });
}

describe('QuickAddView: photos', () => {
	it('phone: shows chosen photos big, the first primary, the strip ending in the add tile', async () => {
		setup();
		expect(screen.getByRole('button', { name: 'Add a photo' })).toBeInTheDocument();
		await choose([jpeg('a.jpg'), jpeg('b.jpg')]);
		expect(screen.getByRole('img', { name: 'Photo 1 (a.jpg)' })).toBeInTheDocument();
		expect(
			screen.getByRole('button', { name: 'Show photo 1 (a.jpg), primary' })
		).toBeInTheDocument();
		expect(screen.getByRole('button', { name: 'Show photo 2 (b.jpg)' })).toBeInTheDocument();
		expect(screen.getByRole('button', { name: 'Add a photo' })).toBeInTheDocument();
	});

	it('tapping a thumbnail shows it big; Make primary and Remove act on it', async () => {
		setup();
		await choose([jpeg('a.jpg'), jpeg('b.jpg')]);
		await fireEvent.click(screen.getByRole('button', { name: 'Show photo 2 (b.jpg)' }));
		expect(add.photos.primary?.file.name).toBe('a.jpg');
		await fireEvent.click(screen.getByRole('button', { name: 'Make primary' }));
		expect(add.photos.primary?.file.name).toBe('b.jpg');
		await fireEvent.click(screen.getByRole('button', { name: 'Remove photo 1 (b.jpg)' }));
		expect(add.photos.items.map((p) => p.file.name)).toEqual(['a.jpg']);
	});

	it('wide: a drop zone with the invitation; drop and Ctrl+V add photos', async () => {
		mocks.wide = true;
		setup();
		expect(
			screen.getByRole('button', { name: 'Drop photos, paste (Ctrl+V) or choose files' })
		).toBeInTheDocument();
		await fireEvent.drop(screen.getByRole('group', { name: 'Photos' }), {
			dataTransfer: {
				files: [jpeg('d.jpg'), new File(['x'], 'n.pdf', { type: 'application/pdf' })],
			},
		});
		const pasted = jpeg('p.jpg');
		await fireEvent.paste(window, {
			clipboardData: { items: [{ kind: 'file', getAsFile: () => pasted }] },
		});
		expect(add.photos.items.map((p) => p.file.name)).toEqual(['d.jpg', 'p.jpg']);
	});

	it('says "N of M photos didn\'t upload" with Retry, and Retry uploads them', async () => {
		saveOk();
		mocks.upload.mockImplementation(async (_id: string, f: File) => {
			if (f.name === 'b.jpg') throw new Error('boom');
		});
		setup();
		add.form.type('name', 'Kabel');
		await choose([jpeg('a.jpg'), jpeg('b.jpg'), jpeg('c.jpg')]);
		await fireEvent.click(saveButton());
		expect(await screen.findByText("1 of 3 photos didn't upload")).toBeInTheDocument();
		mocks.upload.mockResolvedValue({});
		const alert = screen.getByText("1 of 3 photos didn't upload").closest('p')!;
		await fireEvent.click(within(alert).getByRole('button', { name: 'Retry' }));
		await vi.waitFor(() =>
			expect(screen.queryByText("1 of 3 photos didn't upload")).not.toBeInTheDocument()
		);
		expect(mocks.upload).toHaveBeenLastCalledWith(
			'i1',
			expect.objectContaining({ name: 'b.jpg' }),
			{ signal: undefined, primary: false }
		);
	});

	it('a save without photos shows the No photo hint', async () => {
		saveOk();
		mocks.problems.mockResolvedValue({ problems: ['no_photo'] });
		setup();
		add.form.type('name', 'Kabel');
		await fireEvent.click(saveButton());
		expect(await screen.findByRole('button', { name: /No photo/ })).toBeInTheDocument();
		expect(mocks.upload).not.toHaveBeenCalled();
	});
});

describe('QuickAddView: the draft', () => {
	const storedDraft = (): StoredDraft => {
		const f = new QuickAdd(memoryStore().store);
		f.form.type('name', 'Kabel');
		f.form.setLocation({ id: 'b', path: 'Attic' }, 'scan');
		return { form: f.form.snapshot(), photos: [], updatedAt: Date.now() };
	};

	async function restored() {
		const { store, state } = memoryStore(storedDraft());
		setup(false, store);
		await add.restoreDraft();
		return state;
	}

	it('shows no banner for a fresh form', () => {
		setup();
		expect(screen.queryByText(/Your draft from earlier is back/)).toBeNull();
	});

	it('shows the draft banner after a restore, and Discard clears the draft and form', async () => {
		const state = await restored();
		expect(await screen.findByText(/Your draft from earlier is back/)).toBeInTheDocument();
		expect(screen.getByLabelText('Name')).toHaveValue('Kabel');
		await fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
		expect(screen.queryByText(/Your draft from earlier is back/)).toBeNull();
		expect(screen.getByLabelText('Name')).toHaveValue('');
		expect(state.draft).toBeNull();
	});

	it('Add to current draft applies the preset, names the change in a toast with Undo', async () => {
		await restored();
		add.open({ location: 'a' });
		expect(await screen.findByText('Draft: Kabel (Attic)')).toBeInTheDocument();
		await fireEvent.click(screen.getByRole('button', { name: 'Move it to Shelf A' }));
		expect(add.form.location?.path).toBe('Garage › Shelf A');
		expect(add.form.field('name').value).toBe('Kabel');
		expect(mocks.toast).toHaveBeenCalledWith(
			'Location: Attic → Garage › Shelf A',
			'success',
			expect.any(Number),
			expect.objectContaining({ action: expect.objectContaining({ label: 'Undo' }) })
		);
		expect(screen.queryByRole('button', { name: 'Start new in Shelf A' })).toBeNull();
	});

	it('Start new asks first, then discards the draft and applies the preset', async () => {
		const state = await restored();
		add.open({ location: 'a' });
		await fireEvent.click(await screen.findByRole('button', { name: 'Start new in Shelf A' }));
		expect(add.form.field('name').value).toBe('Kabel');
		expect(state.draft).not.toBeNull();
		await fireEvent.click(screen.getByRole('button', { name: 'Discard draft' }));
		expect(add.form.field('name').value).toBe('');
		expect(add.form.location?.path).toBe('Garage › Shelf A');
		expect(state.draft).toBeNull();
	});

	it('Discard and Start new wait for a running save', async () => {
		let answer: (found: unknown) => void = () => {};
		mocks.likelyDuplicates.mockReturnValue(new Promise((resolve) => (answer = resolve)));
		mocks.quickAdd.mockRejectedValue(new Error('nope'));
		await restored();
		add.open({ location: 'a' });
		const buttons = () =>
			['Discard', 'Start new in Shelf A', 'Move it to Shelf A'].map((name) =>
				screen.getByRole('button', { name })
			);
		await screen.findByRole('button', { name: 'Start new in Shelf A' });
		buttons().forEach((button) => expect(button).toBeEnabled());
		void add.save();
		await vi.waitFor(() => buttons().forEach((button) => expect(button).toBeDisabled()));
		answer({ candidates: [] });
		await vi.waitFor(() => buttons().forEach((button) => expect(button).toBeEnabled()));
	});
});

describe('QuickAddView: the order of the form', () => {
	it('follows the spec: Name, Location, Asset tag, Quantity, Tags, Description', () => {
		setup();
		const at = (text: string | RegExp) => screen.getAllByText(text, { selector: 'label, span' })[0];
		const order = [
			at('Name'),
			at('Location'),
			at('Asset tag'),
			at('Quantity'),
			at('Tags'),
			at('Description'),
		];
		for (let i = 1; i < order.length; i++) {
			expect(
				order[i - 1].compareDocumentPosition(order[i]) & Node.DOCUMENT_POSITION_FOLLOWING
			).toBeTruthy();
		}
	});
});

describe('QuickAddView: barcode lookup', () => {
	const typeBarcode = async (value: string, how: 'blur' | 'enter' = 'blur') => {
		const field = screen.getByLabelText('Product barcode');
		await fireEvent.input(field, { target: { value } });
		if (how === 'enter') await fireEvent.keyDown(field, { key: 'Enter' });
		else await fireEvent.blur(field);
	};

	it('a typed barcode with a wrong check digit shows an inline error, and Save says to fix it', async () => {
		setup();
		await fireEvent.input(screen.getByLabelText('Name'), { target: { value: 'Drill' } });
		await typeBarcode('4006381333932');
		expect(await screen.findByText('Check digit is wrong')).toBeInTheDocument();
		expect(mocks.lookup).not.toHaveBeenCalled();
		await fireEvent.click(saveButton());
		expect(await screen.findByText('Fix the Product barcode first')).toBeInTheDocument();
		expect(mocks.quickAdd).not.toHaveBeenCalled();
	});

	it('a typed valid EAN on leaving the field fills Name and Manufacturer with Lookup chips and shows the card', async () => {
		setup();
		await typeBarcode(EAN);
		const card = await screen.findByTestId('lookup-card');
		expect(within(card).getByText('Stabilo Point 88')).toBeInTheDocument();
		expect(within(card).getByText(/STABILO/)).toBeInTheDocument();
		expect(within(card).getByText('stock image, not attached')).toBeInTheDocument();
		expect(screen.getByLabelText('Name')).toHaveValue('Stabilo Point 88');
		expect(screen.getByLabelText('Manufacturer')).toHaveValue('STABILO');
		expect(screen.getAllByText('Lookup').length).toBeGreaterThanOrEqual(2);
	});

	it('Enter runs the lookup too', async () => {
		setup();
		await typeBarcode(EAN, 'enter');
		expect(await screen.findByTestId('lookup-card')).toBeInTheDocument();
	});

	it('an invalid check digit does nothing', async () => {
		setup();
		await typeBarcode('4006381333932');
		expect(mocks.lookup).not.toHaveBeenCalled();
		expect(screen.queryByTestId('lookup-card')).toBeNull();
	});

	it('a typed Name stays and the lookup title becomes a Lookup pill that use applies', async () => {
		setup();
		await fireEvent.input(screen.getByLabelText('Name'), { target: { value: 'Marker' } });
		await typeBarcode(EAN);
		const use = await screen.findByRole('button', {
			name: 'Use Lookup value for Name: Stabilo Point 88',
		});
		expect(screen.getByLabelText('Name')).toHaveValue('Marker');
		await fireEvent.click(use);
		expect(screen.getByLabelText('Name')).toHaveValue('Stabilo Point 88');
	});

	it('says so when the lookup found nothing, hit its limit or had no network, and keeps the barcode', async () => {
		for (const [status, words] of [
			['miss', 'Lookup found nothing'],
			['limit_reached', 'Lookup limit reached for today'],
		] as const) {
			mocks.lookup.mockResolvedValue(HIT({ status, product: null }));
			const { unmount } = setup();
			await typeBarcode(EAN);
			expect(await screen.findByText(words)).toBeInTheDocument();
			expect(screen.getByLabelText('Product barcode')).toHaveValue(EAN);
			unmount();
		}
		mocks.lookup.mockRejectedValue(new Error('offline'));
		setup();
		await typeBarcode(EAN);
		expect(await screen.findByText('Lookup is not available right now')).toBeInTheDocument();
		await fireEvent.input(screen.getByLabelText('Name'), { target: { value: 'Pen' } });
		expect(saveButton()).toBeEnabled();
	});

	it('Look up again asks for a fresh answer', async () => {
		setup();
		await typeBarcode(EAN);
		await fireEvent.click(await screen.findByRole('button', { name: 'Look up again' }));
		expect(mocks.lookup).toHaveBeenLastCalledWith(EAN, expect.objectContaining({ refresh: true }));
	});

	it('a barcode that matches an item opens the duplicate sheet at once', async () => {
		mocks.matchItems.mockResolvedValue({
			code: EAN,
			items: [
				{
					id: 'i9',
					name: 'Fineliner box',
					assetId: null,
					thumbnailId: null,
					archived: false,
					path: [],
				},
			],
		});
		setup();
		await typeBarcode(EAN);
		expect(await screen.findByText('You may already have this')).toBeInTheDocument();
		expect(screen.getByText('Fineliner box')).toBeInTheDocument();
		expect(mocks.lookup).not.toHaveBeenCalled();
	});

	it('the card and the pills survive a reload through the draft', async () => {
		const { store } = memoryStore();
		const first = setup(true, store);
		await fireEvent.input(screen.getByLabelText('Name'), { target: { value: 'Marker' } });
		await typeBarcode(EAN);
		await screen.findByTestId('lookup-card');
		await add.flushDraft();
		first.unmount();
		stopWatching();
		const again = new QuickAdd(store);
		await again.restoreDraft();
		render(QuickAddView, { add: again });
		expect(screen.getByTestId('lookup-card')).toBeInTheDocument();
		expect(
			screen.getByRole('button', { name: 'Use Lookup value for Name: Stabilo Point 88' })
		).toBeInTheDocument();
	});
});

describe('QuickAddView: the photo AI', () => {
	const jpeg = (name: string) => new File(['x'], name, { type: 'image/jpeg' });
	const answer = (name: string) => ({
		items: [{ name, quantity: 1 }],
		message: '',
		compressed_images: [],
	});

	it('shows the AI status under the photos and fills the form with the AI chip', async () => {
		let release!: (v: unknown) => void;
		mocks.detect.mockReturnValue(new Promise((r) => (release = r)));
		setup();
		expect(screen.queryByTestId('ai-status')).not.toBeInTheDocument();
		add.photos.add([jpeg('a.jpg'), jpeg('b.jpg')]);
		expect(await screen.findByText('Looking at 2 photos…')).toBeInTheDocument();
		release(answer('Drill'));
		expect(
			await screen.findByText('Filled empty fields · another photo refines it')
		).toBeInTheDocument();
		expect(screen.getByLabelText('Name')).toHaveValue('Drill');
		expect(add.form.field('name').source).toBe('ai');
	});

	it('says AI unavailable and the form keeps working when the call fails', async () => {
		mocks.detect.mockRejectedValue(new Error('500'));
		setup();
		add.photos.add([jpeg('a.jpg')]);
		expect(await screen.findByText('AI unavailable · type the rest')).toBeInTheDocument();
		await fireEvent.input(screen.getByLabelText('Name'), { target: { value: 'Saw' } });
		expect(saveButton()).toBeEnabled();
	});
});

describe('QuickAddView: labels on their own line below 1024px', () => {
	const stacked = ['Name', 'Quantity', 'Location', 'Asset tag'];

	it('puts each label above its value, in the label column from 1024px', () => {
		setup();
		for (const text of stacked) {
			const label = screen.getByText(text, { selector: 'label, span' });
			expect(label).toHaveClass(...FIELD_LABEL.split(' '));
			expect(label.parentElement).toHaveClass(...FIELD_LINE.split(' '));
		}
	});

	it('puts the source chip under the value below 1024px', async () => {
		setup();
		await fireEvent.input(screen.getByLabelText('Name'), { target: { value: 'Drill' } });
		add.form.fill('manufacturer', 'Bosch', 'ai');
		await waitFor(() => expect(screen.getAllByTestId('source-chip')).toHaveLength(2));
		const chips = screen.getAllByTestId('source-chip');
		for (const chip of chips) {
			expect(chip.parentElement).toHaveClass('flex-col', 'items-start', 'lg:flex-row');
		}
	});
});

describe('QuickAddView: Tell the AI', () => {
	const noteBox = () => screen.queryByLabelText('Note for the AI');

	beforeEach(() => {
		mocks.detect.mockResolvedValue({ items: [{ name: 'Socket', quantity: 1 }], message: '' });
		mocks.correct.mockResolvedValue({
			items: [
				{ name: 'Dishwasher spray arm', quantity: 1, description: 'Spare part' },
				{ name: 'Second thing', quantity: 1 },
			],
			message: '',
		});
	});

	it('phone: a "Tell the AI…" line once there is a photo, which opens the box and focuses it', async () => {
		setup();
		expect(screen.queryByRole('button', { name: 'Tell the AI…' })).not.toBeInTheDocument();
		await choose([jpeg('a.jpg')]);
		expect(noteBox()).not.toBeInTheDocument();
		await fireEvent.click(screen.getByRole('button', { name: 'Tell the AI…' }));
		expect(noteBox()).toBeInTheDocument();
		await waitFor(() => expect(noteBox()).toHaveFocus());
	});

	it('wide: the box shows open under the AI status once there is a photo', async () => {
		mocks.wide = true;
		setup();
		expect(noteBox()).not.toBeInTheDocument();
		await choose([jpeg('a.jpg')]);
		expect(noteBox()).toBeInTheDocument();
		expect(screen.queryByRole('button', { name: 'Tell the AI…' })).not.toBeInTheDocument();
	});

	it('phone: a note brought back with the draft shows the box open', async () => {
		setup();
		add.form.aiNote = 'a spare part for the dishwasher';
		await choose([jpeg('a.jpg')]);
		expect(noteBox()).toHaveValue('a spare part for the dishwasher');
	});

	it('asks for one item, fills from the first answer, keeps the note and says so', async () => {
		setup();
		await choose([jpeg('a.jpg')]);
		await waitFor(() => expect(add.form.field('name').value).toBe('Socket'));
		await fireEvent.click(screen.getByRole('button', { name: 'Tell the AI…' }));
		await fireEvent.input(noteBox()!, { target: { value: 'a spare part for the dishwasher' } });
		await fireEvent.click(screen.getByRole('button', { name: 'Tell the AI' }));
		await waitFor(() => expect(add.form.field('name').value).toBe('Dishwasher spray arm'));
		const [, , note, options] = mocks.correct.mock.calls[0];
		expect(note).toBe('a spare part for the dishwasher');
		expect(options.singleItem).toBe(true);
		expect(noteBox()).toHaveValue('a spare part for the dishwasher');
		expect(screen.getByTestId('ai-status')).toHaveTextContent('Changed: Name, Description');
		await waitFor(() =>
			expect(mocks.toast).toHaveBeenCalledWith('Changed: Name, Description', 'success')
		);
	});

	it('sends the note with the next photo run and keeps it in the draft', async () => {
		const { state, store } = memoryStore();
		setup(true, store);
		await choose([jpeg('a.jpg')]);
		await fireEvent.click(screen.getByRole('button', { name: 'Tell the AI…' }));
		await fireEvent.input(noteBox()!, { target: { value: 'it is a 10 mm socket' } });
		await choose([jpeg('b.jpg')]);
		await waitFor(() => expect(mocks.detect).toHaveBeenCalledTimes(2));
		expect(mocks.detect.mock.calls[1][1].extraInstructions).toContain('it is a 10 mm socket');
		await waitFor(() =>
			expect(screen.getByTestId('ai-status')).toHaveTextContent('with your note')
		);
		await add.flushDraft();
		expect(state.draft?.form.aiNote).toBe('it is a 10 mm socket');
	});

	it('Retry after a failed note sends it again and says what changed', async () => {
		setup();
		await choose([jpeg('a.jpg')]);
		await waitFor(() => expect(add.form.field('name').value).toBe('Socket'));
		mocks.correct.mockRejectedValueOnce(new Error('500'));
		await fireEvent.click(screen.getByRole('button', { name: 'Tell the AI…' }));
		await fireEvent.input(noteBox()!, { target: { value: 'a spray arm' } });
		await fireEvent.click(screen.getByRole('button', { name: 'Tell the AI' }));
		expect(await screen.findByText('AI unavailable · type the rest')).toBeInTheDocument();
		await fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
		await waitFor(() =>
			expect(mocks.toast).toHaveBeenLastCalledWith('Changed: Name, Description', 'success')
		);
		expect(mocks.correct.mock.calls.map((c) => c[2])).toEqual(['a spray arm', 'a spray arm']);
		expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
	});
});

describe('QuickAddView: while the AI reads', () => {
	afterEach(() => vi.useRealTimers());

	const hangs = (_f: unknown, o: { signal: AbortSignal }) =>
		new Promise((_resolve, reject) =>
			o.signal.addEventListener('abort', () => reject(new DOMException('x', 'AbortError')))
		);

	it('counts the seconds, and Cancel stops it without an error', async () => {
		vi.useFakeTimers();
		mocks.detect.mockImplementation(hangs);
		setup();
		add.photos.add([jpeg('a.jpg')]);
		await vi.advanceTimersByTimeAsync(0);
		expect(screen.getByTestId('ai-seconds')).toHaveTextContent('0 s');
		await vi.advanceTimersByTimeAsync(3000);
		expect(screen.getByTestId('ai-seconds')).toHaveTextContent('3 s');
		await fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
		await vi.advanceTimersByTimeAsync(0);
		expect(mocks.detect.mock.calls[0][1].signal.aborted).toBe(true);
		expect(screen.queryByTestId('ai-status')).not.toBeInTheDocument();
		expect(screen.queryByTestId('ai-seconds')).not.toBeInTheDocument();
		expect(screen.getByLabelText('Name')).toHaveValue('');
		expect(mocks.toast).not.toHaveBeenCalled();
	});

	it('Retry after a failed reading reads the photos again', async () => {
		mocks.detect.mockRejectedValueOnce(new Error('500'));
		setup();
		add.photos.add([jpeg('a.jpg')]);
		const retry = await screen.findByRole('button', { name: 'Retry' });
		mocks.detect.mockResolvedValue({ items: [{ name: 'Drill', quantity: 1 }], message: '' });
		await fireEvent.click(retry);
		await waitFor(() => expect(screen.getByLabelText('Name')).toHaveValue('Drill'));
		expect(mocks.detect).toHaveBeenCalledTimes(2);
	});
});

describe('QuickAddView: going to the field that stops Save (#213 A11)', () => {
	it('opens More and focuses the field, from Save and from the message', async () => {
		setup();
		await fireEvent.input(screen.getByLabelText('Name'), { target: { value: 'Kabel' } });
		const price = screen.getByLabelText('Price');
		await fireEvent.input(price, { target: { value: 'abc' } });
		const fold = price.closest('details')!;
		expect(fold.open).toBe(false);
		expect(screen.getByText('Price must be a number, such as 4.50')).toBeInTheDocument();

		await fireEvent.click(saveButton());
		expect(fold.open).toBe(true);
		expect(price).toHaveFocus();
		expect(mocks.quickAdd).not.toHaveBeenCalled();

		price.blur();
		fold.open = false;
		await fireEvent.click(screen.getByRole('button', { name: 'Fix the Price first' }));
		expect(fold.open).toBe(true);
		expect(price).toHaveFocus();
	});
});
