import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	get: vi.fn(),
	fromDraft: vi.fn(),
	undoState: vi.fn(),
	upload: vi.fn(),
	deleteAttachment: vi.fn(),
	refreshCounts: vi.fn(),
	revalidate: vi.fn(),
	toast: vi.fn(),
	load: vi.fn(),
	shown: { id: null as string | null },
}));
vi.mock('$lib/api/items', () => ({
	items: {
		get: mocks.get,
		fromDraft: mocks.fromDraft,
		undoState: mocks.undoState,
		uploadAttachment: mocks.upload,
		deleteAttachment: mocks.deleteAttachment,
	},
}));
vi.mock('$lib/search/counts.svelte', () => ({ searchCounts: { refresh: mocks.refreshCounts } }));
vi.mock('$lib/search/searchState.svelte', () => ({
	searchState: { revalidate: mocks.revalidate },
}));
vi.mock('$lib/services/undoableToast', () => ({ undoableToast: mocks.toast }));
vi.mock('$lib/stores/ui.svelte', () => ({ showToast: vi.fn() }));
vi.mock('./item-detail.svelte', () => ({
	itemDetailWorkflow: {
		get item() {
			return mocks.shown.id ? { id: mocks.shown.id } : null;
		},
		load: mocks.load,
	},
}));

import type { DuplicateCandidate } from '$lib/api/items';
import type { ItemDetail } from '$lib/types';
import { QuickAddForm } from './quickAddForm.svelte';
import { QuickAddPhotos } from './quickAddPhotos.svelte';
import { THUMBNAIL_POLL_MS, ThisIsIt, planLines } from './quickAddThisIsIt.svelte';

function existing(over: Partial<ItemDetail> = {}): ItemDetail {
	return {
		id: 'old',
		name: 'Bosch Drill',
		description: null,
		quantity: 1,
		assetId: '1000-005',
		insured: false,
		archived: false,
		manufacturer: 'Bosch',
		modelNumber: null,
		serialNumber: '',
		purchasePrice: null,
		purchaseFrom: null,
		notes: null,
		parent: { id: 'garage', name: 'Garage' },
		tags: [],
		fields: [],
		attachments: [
			{ id: 'a0', title: 'x', type: 'photo', primary: true, mimeType: null, createdAt: null },
		],
		thumbnailId: 'a0',
		path: [{ id: 'garage', name: 'Garage' }],
		createdAt: null,
		updatedAt: null,
		state: { status: 'home', loan: null },
		...over,
	} as ItemDetail;
}

const candidate = { id: 'old', name: 'Bosch Drill' } as DuplicateCandidate;
const file = (name: string) => new File(['x'], name, { type: 'image/jpeg' });

function draft() {
	const form = new QuickAddForm();
	form.set('name', 'Drill', null);
	form.set('model', 'GSR 12', null);
	form.set('serial', 'S-1', null);
	form.set('manufacturer', 'Other maker', null);
	form.set('assetTag', '000-312', 'printed');
	form.setLocation({ id: 'attic', path: 'Attic › Box' }, null);
	const photos = new QuickAddPhotos();
	photos.add([file('a.jpg'), file('b.jpg')]);
	return { form, photos };
}

const labels = (lines: { label: string }[]) => lines.map((l) => l.label);

describe('planLines', () => {
	it('offers photos, the tag, empty fields only and the move, all ticked', () => {
		const { form, photos } = draft();
		const lines = planLines(form, photos.items.length, existing());
		expect(labels(lines)).toEqual([
			'Add my 2 photos',
			'Put tag 000-312 on it',
			'Fill Model, Serial',
			'Move it to Attic › Box',
		]);
		expect(lines.every((l) => l.checked)).toBe(true);
	});

	it('never offers the tag the existing item already has, nor a field it already fills', () => {
		const { form, photos } = draft();
		const lines = planLines(
			form,
			photos.items.length,
			existing({ assetId: '000-007', serialNumber: 'S-0' })
		);
		expect(labels(lines)).toEqual(['Add my 2 photos', 'Fill Model', 'Move it to Attic › Box']);
	});

	it('does not offer the tag while Move tag here is pending: its holder still has it', () => {
		const { form, photos } = draft();
		form.setMoveFrom({ id: 'holder', name: 'Saw', isLocation: false });
		const lines = planLines(form, photos.items.length, existing());
		expect(labels(lines)).not.toContain('Put tag 000-312 on it');
	});

	it('treats an automatic-zone asset ID as untagged', () => {
		const { form } = draft();
		expect(labels(planLines(form, 0, existing({ assetId: '1000-005' })))).toContain(
			'Put tag 000-312 on it'
		);
	});

	it('fills the Barcode custom field only while it is empty', () => {
		const { form } = draft();
		form.set('barcode', '4006381333931', 'scan');
		const filled = existing({ fields: [{ name: 'Barcode', type: 'text', textValue: '1' }] });
		expect(labels(planLines(form, 0, filled))[1]).toBe('Fill Model, Serial');
		expect(labels(planLines(form, 0, existing()))[1]).toBe('Fill Model, Serial, Barcode');
	});

	it('words the move by the item state', () => {
		const { form } = draft();
		const lent = existing({
			state: { status: 'lent', loan: { lentTo: 'J' } } as ItemDetail['state'],
		});
		const gone = existing({ archived: true, state: { status: 'gone', loan: null } });
		expect(labels(planLines(form, 0, lent))).toContain('Mark returned and move it to Attic › Box');
		expect(labels(planLines(form, 0, gone))).toContain('Bring it back and move it to Attic › Box');
	});

	it('on a gone item in the same place the line is Bring it back; at home in the same place there is none', () => {
		const { form } = draft();
		form.setLocation({ id: 'garage', path: 'Garage' }, null);
		const gone = existing({ archived: true, state: { status: 'gone', loan: null } });
		expect(labels(planLines(form, 0, gone))).toContain('Bring it back');
		expect(labels(planLines(form, 0, existing())).join()).not.toMatch(/move|back/i);
	});

	it('has nothing to tick for an empty draft', () => {
		expect(planLines(new QuickAddForm(), 0, existing())).toEqual([]);
	});
});

describe('ThisIsIt: apply', () => {
	let form: QuickAddForm;
	let photos: QuickAddPhotos;
	let discard: () => void;
	let flow: ThisIsIt;
	const stateResult = {
		message: 'Updated from your draft',
		undo: { before: {}, after: {} },
		state: {},
	};

	beforeEach(() => {
		vi.useFakeTimers();
		Object.values(mocks).forEach((m) => typeof m === 'function' && m.mockReset());
		mocks.shown.id = null;
		({ form, photos } = draft());
		discard = vi.fn();
		flow = new ThisIsIt(form, photos, discard);
		mocks.get.mockResolvedValue(existing());
		mocks.fromDraft.mockResolvedValue(stateResult);
		mocks.refreshCounts.mockResolvedValue(undefined);
		let uploads = 0;
		mocks.upload.mockImplementation(async () => {
			uploads += 1;
			return {
				attachments: [
					{ id: 'a0' },
					...Array.from({ length: uploads }, (_, i) => ({ id: `n${i + 1}` })),
				],
			};
		});
	});
	afterEach(() => vi.useRealTimers());

	it('writes the ticked fields, tag and move in one call, then uploads the photos, then clears the draft', async () => {
		expect(await flow.begin(candidate)).toBe('sheet');

		expect(await flow.apply()).toBe(true);

		expect(mocks.fromDraft).toHaveBeenCalledTimes(1);
		expect(mocks.fromDraft).toHaveBeenCalledWith(
			'old',
			{
				values: { modelNumber: 'GSR 12', serialNumber: 'S-1' },
				assetId: '000-312',
				locationId: 'attic',
			},
			undefined
		);
		expect(mocks.upload).toHaveBeenCalledTimes(2);
		expect(discard).toHaveBeenCalledOnce();
		expect(mocks.refreshCounts).toHaveBeenCalled();
		expect(mocks.toast).toHaveBeenCalledWith(
			'Updated Bosch Drill from your draft',
			expect.objectContaining({ undone: expect.any(String) })
		);
	});

	it('leaves out what was unticked', async () => {
		await flow.begin(candidate);
		flow.toggle('tag');
		flow.toggle('photos');
		flow.toggle('move');

		await flow.apply();

		expect(mocks.fromDraft.mock.calls[0][1]).toEqual({
			values: { modelNumber: 'GSR 12', serialNumber: 'S-1' },
		});
		expect(mocks.upload).not.toHaveBeenCalled();
	});

	it('makes no state call when only photos are ticked', async () => {
		await flow.begin(candidate);
		for (const key of ['tag', 'fields', 'move'] as const) flow.toggle(key);

		await flow.apply();

		expect(mocks.fromDraft).not.toHaveBeenCalled();
		expect(mocks.upload).toHaveBeenCalledTimes(2);
	});

	it('keeps the draft and uploads nothing when the write is refused', async () => {
		mocks.fromDraft.mockRejectedValue(new Error('Asset ID 000-312 is already on item Saw'));
		await flow.begin(candidate);

		expect(await flow.apply()).toBe(false);

		expect(flow.error).toBe('Asset ID 000-312 is already on item Saw');
		expect(mocks.upload).not.toHaveBeenCalled();
		expect(discard).not.toHaveBeenCalled();
	});

	it('Undo puts the write back, then deletes each uploaded photo only once Homebox made its thumbnail', async () => {
		await flow.begin(candidate);
		await flow.apply();
		const undo = mocks.toast.mock.calls[0][1].run as () => Promise<void>;
		mocks.undoState.mockResolvedValue(stateResult);
		mocks.deleteAttachment.mockResolvedValue({});
		const withThumbs = (n1: boolean, n2: boolean) =>
			existing({
				attachments: [
					{ id: 'n1', hasThumbnail: n1 },
					{ id: 'n2', hasThumbnail: n2 },
				] as ItemDetail['attachments'],
			});
		mocks.get
			.mockReset()
			.mockResolvedValueOnce(withThumbs(false, false))
			.mockResolvedValueOnce(withThumbs(true, false))
			.mockResolvedValueOnce(withThumbs(true, false))
			.mockResolvedValue(withThumbs(true, true));

		const done = undo();
		await vi.advanceTimersByTimeAsync(10);
		expect(mocks.deleteAttachment).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(THUMBNAIL_POLL_MS);
		expect(mocks.deleteAttachment.mock.calls.map((c) => c[1])).toEqual(['n1']);
		await vi.runAllTimersAsync();
		await done;

		expect(mocks.undoState).toHaveBeenCalledWith('old', stateResult.undo);
		expect(mocks.deleteAttachment.mock.calls.map((c) => c[1])).toEqual(['n1', 'n2']);
	});

	it('Undo keeps a photo whose thumbnail never shows up, and says so', async () => {
		await flow.begin(candidate);
		await flow.toggle('tag');
		await flow.apply();
		const undo = mocks.toast.mock.calls[0][1].run as () => Promise<void>;
		mocks.undoState.mockResolvedValue(stateResult);
		mocks.get.mockReset().mockResolvedValue(
			existing({
				attachments: [
					{ id: 'n1', hasThumbnail: false },
					{ id: 'n2', hasThumbnail: false },
				] as ItemDetail['attachments'],
			})
		);
		const done = expect(undo()).rejects.toThrow('2 of the photos could not be removed');
		await vi.runAllTimersAsync();
		await done;
		expect(mocks.deleteAttachment).not.toHaveBeenCalled();
	});

	it('refreshes the counts and an open Search after the write and after Undo', async () => {
		await flow.begin(candidate);
		await flow.toggle('photos');
		await flow.apply();
		expect(mocks.revalidate).toHaveBeenCalledTimes(1);
		mocks.undoState.mockResolvedValue(stateResult);
		await mocks.toast.mock.calls[0][1].run();
		expect(mocks.revalidate).toHaveBeenCalledTimes(2);
		expect(mocks.refreshCounts).toHaveBeenCalledTimes(2);
	});

	it('does not claim the primary photo: the existing one stays', async () => {
		await flow.begin(candidate);
		await flow.apply();
		expect(mocks.upload.mock.calls.map((c) => c[2].primary)).toEqual([false, false]);
	});

	it('Undo deletes nothing when the item changed since', async () => {
		await flow.begin(candidate);
		await flow.apply();
		const undo = mocks.toast.mock.calls[0][1].run as () => Promise<void>;
		mocks.undoState.mockRejectedValue(new Error('The item has changed since'));

		await expect(undo()).rejects.toThrow('changed since');
		expect(mocks.deleteAttachment).not.toHaveBeenCalled();
	});

	it('reloads the item page when Undo runs while it is showing the item', async () => {
		await flow.begin(candidate);
		await flow.toggle('photos');
		await flow.apply();
		mocks.shown.id = 'old';
		mocks.undoState.mockResolvedValue(stateResult);

		await mocks.toast.mock.calls[0][1].run();

		expect(mocks.load).toHaveBeenCalledWith('old');
	});

	it('says how many photos did not upload', async () => {
		mocks.upload.mockRejectedValueOnce(new Error('boom'));
		await flow.begin(candidate);

		await flow.apply();

		expect(mocks.toast.mock.calls[0][0]).toBe(
			'Updated Bosch Drill from your draft; 1 photo did not upload'
		);
	});
});

describe('ThisIsIt: begin', () => {
	it('answers nothing when there is nothing to tick', async () => {
		const flow = new ThisIsIt(new QuickAddForm(), new QuickAddPhotos(), vi.fn());
		mocks.get.mockResolvedValue(existing());
		expect(await flow.begin(candidate)).toBe('nothing');
		expect(flow.open).toBe(false);
	});

	it('knows whether the draft holds more than presets', () => {
		const form = new QuickAddForm();
		const flow = new ThisIsIt(form, new QuickAddPhotos(), vi.fn());
		form.setLocation({ id: 'a', path: 'A' }, 'lastUsed');
		expect(flow.draftHoldsMore).toBe(false);
		form.set('name', 'Drill', null);
		expect(flow.draftHoldsMore).toBe(true);
	});
});

describe('ThisIsIt: what the view does next', () => {
	it('opens at once when there is nothing to tick and the draft holds only presets', async () => {
		const discard = vi.fn();
		const flow = new ThisIsIt(new QuickAddForm(), new QuickAddPhotos(), discard);
		mocks.get.mockResolvedValue(existing());
		expect(await flow.choose(candidate)).toBe('open');
		expect(discard).toHaveBeenCalled();
	});

	it('asks first when the draft holds more than presets', async () => {
		const form = new QuickAddForm();
		form.set('name', 'Drill', null);
		const discard = vi.fn();
		const flow = new ThisIsIt(form, new QuickAddPhotos(), discard);
		mocks.get.mockResolvedValue(existing());
		expect(await flow.choose(candidate)).toBe('confirm');
		expect(discard).not.toHaveBeenCalled();
	});

	it('shows the checklist when there is something to give', async () => {
		const { form, photos } = draft();
		const flow = new ThisIsIt(form, photos, vi.fn());
		mocks.get.mockResolvedValue(existing());
		expect(await flow.choose(candidate)).toBe('checklist');
	});

	it('Just open closes the checklist and asks first, and confirming discards the draft', () => {
		const { form, photos } = draft();
		const discard = vi.fn();
		const flow = new ThisIsIt(form, photos, discard);
		flow.justOpen(candidate);
		expect(flow.confirming).toEqual(candidate);
		expect(flow.open).toBe(false);
		expect(discard).not.toHaveBeenCalled();
		expect(flow.confirmOpen()).toBe('old');
		expect(discard).toHaveBeenCalled();
		expect(flow.confirming).toBeNull();
	});

	it('cancelling the question keeps the draft', () => {
		const discard = vi.fn();
		const flow = new ThisIsIt(new QuickAddForm(), new QuickAddPhotos(), discard);
		flow.justOpen(candidate);
		flow.cancelConfirm();
		expect(flow.confirming).toBeNull();
		expect(discard).not.toHaveBeenCalled();
	});
});
