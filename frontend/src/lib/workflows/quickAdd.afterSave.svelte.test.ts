import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	quickAdd: vi.fn(),
	problems: vi.fn(),
	likelyDuplicates: vi.fn(),
	upload: vi.fn(),
	pathOf: vi.fn(),
	matchItems: vi.fn(),
	lookup: vi.fn(),
}));
vi.mock('$lib/api/barcode', () => ({
	barcode: { items: mocks.matchItems, lookup: mocks.lookup },
}));
vi.mock('$lib/api/items', () => ({
	items: {
		quickAdd: mocks.quickAdd,
		problems: mocks.problems,
		likelyDuplicates: mocks.likelyDuplicates,
		uploadAttachment: mocks.upload,
	},
}));
vi.mock('$lib/stores/locations.svelte', () => ({ locationStore: { pathOf: mocks.pathOf } }));
vi.mock('$lib/utils/quickAddLocation', async (importOriginal) => ({
	...(await importOriginal<typeof import('$lib/utils/quickAddLocation')>()),
	saveLastLocation: vi.fn(),
	loadLastLocation: () => null,
}));

import type { DraftStore, StoredDraft } from '$lib/services/quickAddDraftStore';
import { QuickAdd } from './quickAdd.svelte';

/** An in-memory stand-in for the IndexedDB store. */
function memoryStore(initial: StoredDraft | null = null) {
	const state = { draft: initial };
	const store: DraftStore = {
		load: async () => state.draft,
		save: async (d) => {
			state.draft = { ...structuredClone({ ...d, photos: [] }), photos: d.photos };
			return true;
		},
		clear: async () => {
			state.draft = null;
		},
		summary: async () => null,
	};
	return { state, store };
}

const photo = (name: string) => new File(['x'], name, { type: 'image/jpeg' });
const EAN = '4006381333931';

function ready(store?: DraftStore): QuickAdd {
	const add = new QuickAdd(store);
	add.form.type('name', 'Kabel');
	add.form.setLocation({ id: 'a', path: 'Garage' }, null);
	return add;
}

beforeEach(() => {
	Object.values(mocks).forEach((m) => m.mockReset());
	mocks.pathOf.mockImplementation((id: string) => (id === 'a' ? 'Garage' : undefined));
	mocks.likelyDuplicates.mockResolvedValue({ candidates: [] });
	mocks.matchItems.mockResolvedValue({ code: EAN, items: [] });
	mocks.lookup.mockResolvedValue({ code: EAN, status: 'miss', product: null, cached: false });
	mocks.quickAdd.mockResolvedValue({
		item: { id: 'i1', name: 'Kabel', assetId: null },
		movedFrom: null,
	});
	mocks.problems.mockResolvedValue({ problems: [] });
});

describe('QuickAdd: failed photos stay in the draft', () => {
	it('keeps the failed photos and the saved item in the stored draft, drops it once all uploaded', async () => {
		const { state, store } = memoryStore();
		mocks.upload.mockImplementation(async (_id: string, f: File) => {
			if (f.name === 'b.jpg') throw new Error('boom');
		});
		const add = ready(store);
		add.photos.add([photo('a.jpg'), photo('b.jpg')]);
		await add.save();
		expect(state.draft?.saved).toMatchObject({ id: 'i1', name: 'Kabel' });
		expect(state.draft?.photos.map((f) => f.name)).toEqual(['b.jpg']);

		mocks.upload.mockResolvedValue({});
		await add.retryPhotos();
		expect(state.draft).toBeNull();
	});

	it('writes the saved marker before the first upload, so a killed tab cannot save twice', async () => {
		const { state, store } = memoryStore();
		let seen: StoredDraft | null = null;
		mocks.upload.mockImplementation(async () => {
			seen ??= state.draft;
		});
		const add = ready(store);
		add.photos.add([photo('a.jpg')]);
		await add.save();
		expect(seen).not.toBeNull();
		expect((seen as unknown as StoredDraft).saved?.id).toBe('i1');
	});

	it('after a reload the confirmation is back with the failed photos, and Retry works', async () => {
		const { store } = memoryStore();
		mocks.upload.mockRejectedValue(new Error('boom'));
		const first = ready(store);
		first.photos.add([photo('a.jpg')]);
		await first.save();

		const reloaded = new QuickAdd(store);
		expect(await reloaded.restoreDraft()).toBe(true);
		expect(reloaded.phase).toBe('saved');
		expect(reloaded.saved).toMatchObject({ id: 'i1', name: 'Kabel', path: 'Garage' });
		expect(reloaded.photoSummary).toEqual({ total: 1, failed: 1 });

		mocks.upload.mockResolvedValue({});
		await reloaded.retryPhotos();
		expect(reloaded.photoSummary.failed).toBe(0);
		expect(await new QuickAdd(store).restoreDraft()).toBe(false);
	});

	it('Add another discards the failed photos and the stored draft', async () => {
		const { state, store } = memoryStore();
		mocks.upload.mockRejectedValue(new Error('boom'));
		const add = ready(store);
		add.photos.add([photo('a.jpg')]);
		await add.save();
		add.addAnother();
		await Promise.resolve();
		expect(state.draft).toBeNull();
	});

	it('a save without photos leaves no stored draft', async () => {
		const { state, store } = memoryStore();
		const add = ready(store);
		await add.save();
		expect(state.draft).toBeNull();
	});
});

describe('QuickAdd: the chosen primary photo', () => {
	const sent = () =>
		mocks.upload.mock.calls.map(([, f, o]) => [f.name, o.primary === true] as const);

	it('asks for primary on the first photo only', async () => {
		mocks.upload.mockResolvedValue({});
		const add = ready();
		add.photos.add([photo('a.jpg'), photo('b.jpg')]);
		await add.save();
		expect(sent()).toEqual([
			['a.jpg', true],
			['b.jpg', false],
		]);
	});

	it('retries a failed primary with primary set, after a later photo got in first', async () => {
		mocks.upload.mockImplementation(async (_id: string, f: File) => {
			if (f.name === 'a.jpg') throw new Error('boom');
		});
		const add = ready();
		add.photos.add([photo('a.jpg'), photo('b.jpg')]);
		await add.save();
		mocks.upload.mockReset().mockResolvedValue({});
		await add.retryPhotos();
		expect(sent()).toEqual([['a.jpg', true]]);
	});

	it('does not claim primary for a photo that fails after the primary went up', async () => {
		mocks.upload.mockImplementation(async (_id: string, f: File) => {
			if (f.name === 'b.jpg') throw new Error('boom');
		});
		const add = ready();
		add.photos.add([photo('a.jpg'), photo('b.jpg')]);
		await add.save();
		mocks.upload.mockReset().mockResolvedValue({});
		await add.retryPhotos();
		expect(sent()).toEqual([['b.jpg', false]]);
	});

	it('remembers across a reload that the primary is still to upload', async () => {
		const { store } = memoryStore();
		mocks.upload.mockRejectedValue(new Error('boom'));
		const first = ready(store);
		first.photos.add([photo('a.jpg')]);
		await first.save();
		const reloaded = new QuickAdd(store);
		await reloaded.restoreDraft();
		mocks.upload.mockReset().mockResolvedValue({});
		await reloaded.retryPhotos();
		expect(sent()).toEqual([['a.jpg', true]]);
	});
});

describe('QuickAdd: duplicates the person already turned down', () => {
	const candidate = (id: string) => ({
		id,
		name: id,
		assetId: null,
		thumbnailId: null,
		path: [],
		state: { status: 'home', loan: null },
		reasons: ['barcode'],
	});

	it('does not show a candidate rejected from the barcode sheet on Save, but still shows new ones', async () => {
		mocks.matchItems.mockResolvedValue({
			code: EAN,
			items: [{ id: 'i9', name: 'Pens', assetId: null, thumbnailId: null, path: [] }],
		});
		const add = ready();
		add.form.type('barcode', EAN);
		await add.barcode.commit();
		await add.anotherOne();

		mocks.likelyDuplicates.mockResolvedValue({ candidates: [candidate('i9')] });
		await add.save();
		expect(add.duplicates).toEqual([]);
		expect(mocks.quickAdd).toHaveBeenCalledTimes(1);

		add.addAnother();
		add.form.type('name', 'Kabel');
		add.form.setLocation({ id: 'a', path: 'Garage' }, null);
		mocks.likelyDuplicates.mockResolvedValue({ candidates: [candidate('i9'), candidate('i10')] });
		await add.save();
		expect(add.duplicates.map((d) => d.id)).toEqual(['i9', 'i10']);
	});

	it('remembers the rejection in the draft', async () => {
		mocks.matchItems.mockResolvedValue({
			code: EAN,
			items: [{ id: 'i9', name: 'Pens', assetId: null, thumbnailId: null, path: [] }],
		});
		const { store } = memoryStore();
		const add = ready(store);
		add.form.type('barcode', EAN);
		await add.barcode.commit();
		await add.anotherOne();
		await add.flushDraft();
		const reloaded = new QuickAdd(store);
		await reloaded.restoreDraft();
		mocks.likelyDuplicates.mockResolvedValue({ candidates: [candidate('i9')] });
		await reloaded.save();
		expect(reloaded.duplicates).toEqual([]);
	});
});

describe('QuickAdd: an invalid Product barcode', () => {
	it('blocks Save with the inline error instead of waiting for the server', async () => {
		const add = ready();
		add.form.type('barcode', '4006381333932');
		await add.save();
		expect(mocks.quickAdd).not.toHaveBeenCalled();
		expect(mocks.likelyDuplicates).not.toHaveBeenCalled();
		expect(add.barcode.error).toBe('Check digit is wrong');
		expect(add.error).toBe('Fix the Product barcode first');
	});
});
