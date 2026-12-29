/**
 * Scan item after item (#196): what a scan does on the Saved card, while saving and while a
 * question is open, and what must not come along to the next item. Runs the real workflow behind
 * the real scan router; only the API, the location tree and the toasts are stand-ins.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	quickAdd: vi.fn(),
	problems: vi.fn(),
	likelyDuplicates: vi.fn(),
	upload: vi.fn(),
	putAssetId: vi.fn(),
	restoreAssetId: vi.fn(),
	getItem: vi.fn(),
	holdersOf: vi.fn(),
	getEntity: vi.fn(),
	matchItems: vi.fn(),
	lookup: vi.fn(),
	toast: vi.fn(),
	refresh: vi.fn(),
	readNextTag: vi.fn(),
	print: vi.fn(),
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
		putAssetId: mocks.putAssetId,
		restoreAssetId: mocks.restoreAssetId,
		get: mocks.getItem,
	},
}));
vi.mock('$lib/api/entities', () => ({
	entities: { holdersOf: mocks.holdersOf, get: mocks.getEntity },
}));
vi.mock('$lib/stores/device.svelte', () => ({ device: { isTouch: true } }));
vi.mock('$lib/stores/ui.svelte', () => ({ showToast: mocks.toast }));
vi.mock('$lib/services/itemStateChange', () => ({ refreshAfterItemWrite: mocks.refresh }));
vi.mock('$lib/scan/lookup', () => ({ readNextTag: mocks.readNextTag, lookupScan: vi.fn() }));
vi.mock('$lib/stores/locations.svelte', () => ({
	locationStore: {
		pathOf: (id: string) => ({ a: 'Garage', b: 'Attic' })[id],
		flatList: [],
		tree: [],
	},
}));
vi.mock('./printerSettings.svelte', () => ({
	printerSettings: { reserve: vi.fn(async () => [1281, 1282]) },
}));
vi.mock('./tagPrint.svelte', async (original) => ({
	...(await original<typeof import('./tagPrint.svelte')>()),
	tagPrint: { print: mocks.print, reprintLastAction: () => ({ label: 'Reprint last', run() {} }) },
}));
vi.mock('$app/navigation', () => ({ goto: vi.fn() }));
vi.mock('$app/paths', () => ({ resolve: (p: string) => p }));

import { cameraResult } from '$lib/scan/camera/cameraResult.svelte';
import { cameraScan } from '$lib/scan/camera/cameraScan.svelte';
import { scanRouter } from '$lib/scan/scanRouter.svelte';
import type { DraftStore, StoredDraft } from '$lib/services/quickAddDraftStore';
import { QuickAdd } from './quickAdd.svelte';

const EAN_A = '4006381333931';
const EAN_B = '5901234123457';
const LOCATION_B = 'https://hb.test/location/b';

const store = { draft: null as StoredDraft | null };
const draftStore: DraftStore = {
	load: async () => null,
	save: async (d) => {
		store.draft = d;
		return true;
	},
	clear: async () => {
		store.draft = null;
	},
	summary: async () => null,
};

/** A promise answered from outside. */
function later<T>() {
	let resolve!: (value: T) => void;
	let reject!: (error: Error) => void;
	const promise = new Promise<T>((res, rej) => {
		resolve = res;
		reject = rej;
	});
	return { promise, resolve, reject };
}
const settle = () => new Promise((r) => setTimeout(r, 0));
const messages = () => mocks.toast.mock.calls.map(([message]) => message as string);
/** Tap Undo on the newest toast that has one. */
async function tapUndo(): Promise<void> {
	const call = mocks.toast.mock.calls.findLast(([, , , o]) => o?.action?.label === 'Undo');
	await call![3].action.run();
	await settle();
}
const hit = (code: string, title: string) => ({
	code,
	status: 'hit',
	product: { title, brand: null, model: null, description: null },
	cached: false,
	looked_up_at: null,
});
const created = (assetId: string | null = null) => ({
	item: { id: 'i1', name: 'Pen', assetId },
	movedFrom: null,
});
const photo = (name: string) => new File(['x'], name, { type: 'image/jpeg' });

let add: QuickAdd;
let stop: () => void;

beforeEach(() => {
	Object.values(mocks).forEach((m) => m.mockReset());
	store.draft = null;
	mocks.quickAdd.mockResolvedValue(created());
	mocks.problems.mockResolvedValue({ problems: ['not_tagged'] });
	mocks.likelyDuplicates.mockResolvedValue({ candidates: [] });
	mocks.holdersOf.mockImplementation(async (assetId: string) => ({ assetId, holders: [] }));
	mocks.putAssetId.mockImplementation(async (_id: string, assetId: string) => ({
		assetId,
		previousAssetId: 0,
		previousSharedWith: [],
	}));
	mocks.restoreAssetId.mockResolvedValue({ message: 'ok' });
	mocks.matchItems.mockImplementation(async (code: string) => ({ code, items: [] }));
	mocks.lookup.mockImplementation(async (code: string) => hit(code, `Product ${code}`));
	mocks.readNextTag.mockResolvedValue(2000);
	add = new QuickAdd(draftStore);
	add.form.type('name', 'Pen');
	add.form.setLocation({ id: 'a', path: 'Garage' }, null);
	stop = add.startScanning();
});
afterEach(() => stop());

async function scan(raw: string): Promise<void> {
	await scanRouter.submit(raw);
	await settle();
}

describe('a scan on the Saved card', () => {
	it('a product barcode starts the next item at the same location and looks it up', async () => {
		await add.save();
		await scan(EAN_A);
		expect(add.phase).toBe('form');
		expect(add.saved).toBeNull();
		expect(add.form.location).toEqual({ id: 'a', path: 'Garage', source: 'lastUsed' });
		expect(add.form.field('barcode')).toMatchObject({ value: EAN_A, source: 'scan' });
		expect(add.form.field('name').value).toBe(`Product ${EAN_A}`);
	});

	it('a spare tag goes on the untagged saved item, and Undo takes it off again', async () => {
		await add.save();
		mocks.refresh.mockClear();
		mocks.problems.mockResolvedValue({ problems: [] });
		await scan('001-044');
		expect(mocks.putAssetId).toHaveBeenCalledWith('i1', '001-044');
		expect(mocks.refresh).toHaveBeenCalledTimes(1);
		expect(add.phase).toBe('saved');
		expect(add.saved).toMatchObject({ assetId: '001-044', problems: [] });

		mocks.problems.mockResolvedValue({ problems: ['not_tagged'] });
		await tapUndo();
		expect(mocks.restoreAssetId).toHaveBeenCalledWith(
			'i1',
			expect.objectContaining({ assetId: '001-044' })
		);
		expect(mocks.refresh).toHaveBeenCalledTimes(2);
		expect(add.saved).toMatchObject({ assetId: null, problems: ['not_tagged'] });
	});

	it('an automatic asset ID does not count as Tagged', async () => {
		mocks.quickAdd.mockResolvedValue(created('999-012'));
		await add.save();
		await scan('001-044');
		expect(add.saved?.assetId).toBe('001-044');
		await tapUndo();
		expect(add.saved?.assetId).toBe('999-012');
	});

	it('a spare tag starts the next item when the saved one is Tagged', async () => {
		mocks.quickAdd.mockResolvedValue(created('001-040'));
		await add.save();
		await scan('001-044');
		expect(mocks.putAssetId).not.toHaveBeenCalled();
		expect(add.phase).toBe('form');
		expect(add.form.field('assetTag')).toMatchObject({ value: '001-044', source: 'scan' });
	});

	it('a location code starts the next item there', async () => {
		await add.save();
		await scan(LOCATION_B);
		expect(add.phase).toBe('form');
		expect(add.form.location).toEqual({ id: 'b', path: 'Attic', source: 'scan' });
	});

	it('a code the form cannot use shows its message and leaves the card alone', async () => {
		await add.save();
		const card = add.saved;
		mocks.holdersOf.mockResolvedValueOnce({
			holders: [{ id: 'i2', name: 'Drill', isLocation: false }],
		});
		mocks.holdersOf.mockResolvedValueOnce({
			holders: [{ id: 'i2', name: 'Drill', isLocation: false }],
		});
		await scan('001-050');
		expect(messages().at(-1)).toBe('Already on Drill');
		await scan('002-500');
		expect(messages().at(-1)).toBe('No tag 002-500 has been printed');
		await scan('https://hb.test/location/dead');
		expect(messages().at(-1)).toBe('That is not a location in Homebox');
		mocks.getEntity.mockResolvedValue({ id: 'i2', name: 'Drill', isLocation: false });
		await scan('https://hb.test/item/00000000-0000-4000-8000-000000000002');
		expect(messages().at(-1)).toBe('Drill is an item, not a location');
		await scan('hello');
		expect(messages().at(-1)).toContain('not a code this app knows');
		expect(add.phase).toBe('saved');
		expect(add.saved).toBe(card);
		expect(add.assetTag.notice).toBeNull();
		expect(mocks.putAssetId).not.toHaveBeenCalled();
	});

	it('a refused tag write leaves the card as it is and says why', async () => {
		await add.save();
		mocks.putAssetId.mockRejectedValue(new Error('Asset ID 001-044 is already on item Saw'));
		await scan('001-044');
		expect(add.saved?.assetId).toBeNull();
		expect(messages().at(-1)).toBe('Asset ID 001-044 is already on item Saw');
	});

	it('does not start the next item while photos of the saved one failed to upload', async () => {
		mocks.upload.mockRejectedValue(new Error('boom'));
		add.photos.add([photo('a.jpg')]);
		await add.save();
		await scan(EAN_A);
		expect(add.phase).toBe('saved');
		expect(add.photoSummary.failed).toBe(1);
		expect(messages().at(-1)).toMatch(/^Retry the photos/);
		// The tag still goes on the saved item, and the card a reload brings back knows it.
		await scan('001-044');
		expect(add.saved?.assetId).toBe('001-044');
		expect(store.draft?.saved?.assetId).toBe('001-044');
	});

	it('Undo of the tag after the next item started only changes the saved item', async () => {
		await add.save();
		await scan('001-044');
		await scan(EAN_A);
		const form = add.form.snapshot();
		await tapUndo();
		expect(mocks.restoreAssetId).toHaveBeenCalledTimes(1);
		expect(add.phase).toBe('form');
		expect(add.form.snapshot()).toEqual(form);
	});

	it('a tag write that ends after Add another does not bring the card back', async () => {
		await add.save();
		const write = later<unknown>();
		mocks.putAssetId.mockReturnValue(write.promise);
		void scanRouter.submit('001-044');
		await settle();
		add.addAnother();
		write.resolve({ assetId: '001-044', previousAssetId: 0, previousSharedWith: [] });
		await settle();
		expect(add.phase).toBe('form');
		expect(add.saved).toBeNull();
		expect(add.form.field('assetTag').value).toBe('');
	});
});

describe('a save still running when the next item starts', () => {
	it('shows no Saved card over it and sends none of its photos', async () => {
		const upload = later<void>();
		mocks.upload.mockReturnValueOnce(upload.promise);
		add.photos.add([photo('a.jpg')]);
		const saving = add.save();
		await vi.waitFor(() => expect(mocks.upload).toHaveBeenCalled());
		add.discardDraft();
		add.form.type('name', 'Next');
		add.photos.add([photo('next.jpg')]);
		upload.resolve();
		await saving;
		expect(add.phase).toBe('form');
		expect(add.form.field('name').value).toBe('Next');
		expect(add.photos.items).toHaveLength(1);
		expect(add.error).toBeNull();
		expect(store.draft?.saved).toBeUndefined();
	});

	it('a photo retry leaves the next item alone too', async () => {
		mocks.upload.mockRejectedValueOnce(new Error('boom'));
		add.photos.add([photo('a.jpg')]);
		await add.save();
		const upload = later<void>();
		mocks.upload.mockReturnValueOnce(upload.promise);
		const retrying = add.retryPhotos();
		add.addAnother();
		add.photos.add([photo('next.jpg')]);
		upload.resolve();
		await retrying;
		expect(add.photos.primaryPending).toBe(true);
		expect(mocks.upload).toHaveBeenCalledTimes(2);
	});
});

describe('the counts, Search and Cleanup are read again', () => {
	it('after a save, once its photos are up', async () => {
		const upload = later<void>();
		mocks.upload.mockReturnValueOnce(upload.promise);
		add.photos.add([photo('a.jpg')]);
		const saving = add.save();
		await vi.waitFor(() => expect(mocks.upload).toHaveBeenCalled());
		expect(mocks.refresh).not.toHaveBeenCalled();
		upload.resolve();
		await saving;
		expect(mocks.refresh).toHaveBeenCalledTimes(1);
	});

	it('after a photo retry that sent something', async () => {
		mocks.upload.mockRejectedValue(new Error('boom'));
		add.photos.add([photo('a.jpg')]);
		await add.save();
		mocks.refresh.mockClear();
		await add.retryPhotos();
		expect(mocks.refresh).not.toHaveBeenCalled();
		mocks.upload.mockResolvedValue({});
		await add.retryPhotos();
		expect(mocks.refresh).toHaveBeenCalledTimes(1);
	});
});

describe('Undo while the duplicate sheet is open', () => {
	const owned = { id: 'i2', name: 'Drill', assetId: null, thumbnailId: null, path: [] };
	const ownsB = () =>
		mocks.matchItems.mockImplementation(async (code: string) => ({
			code,
			items: code === EAN_B ? [owned] : [],
		}));

	it('of the barcode that asked closes the sheet', async () => {
		ownsB();
		await scan(EAN_A);
		await scan(EAN_B);
		expect(add.duplicates).toHaveLength(1);
		await tapUndo();
		expect(add.form.field('barcode').value).toBe(EAN_A);
		expect(add.asking).toBe(false);
	});

	it('of an earlier scan that takes the barcode off as well closes it too', async () => {
		ownsB();
		await scan(LOCATION_B);
		await scan(EAN_B);
		expect(add.duplicates).toHaveLength(1);
		await tapUndo();
		expect(add.form.field('barcode').value).toBe('');
		expect(add.asking).toBe(false);
	});

	it('that leaves the barcode keeps the question', async () => {
		mocks.likelyDuplicates.mockResolvedValue({ candidates: [{ id: 'i2', name: 'Pen' }] });
		await scan(LOCATION_B);
		await add.save();
		await tapUndo();
		expect(add.form.location?.id).toBe('a');
		expect(add.duplicates).toHaveLength(1);
	});
});

describe('a new item starts with nothing left over', () => {
	const starts: [string, () => void][] = [
		['Add another', () => add.addAnother()],
		['Discard', () => add.discardDraft()],
		['Start new', () => add.startNew()],
	];

	it.each(starts)('%s clears the tag notice', async (_name, start) => {
		await scan('002-500');
		expect(add.assetTag.notice?.kind).toBe('refused');
		start();
		expect(add.assetTag.notice).toBeNull();
	});

	it.each(starts)('%s drops a running barcode lookup', async (_name, start) => {
		const answer = later<unknown>();
		mocks.lookup.mockReturnValue(answer.promise);
		await scan(EAN_A);
		start();
		answer.resolve(hit(EAN_A, 'Late'));
		await settle();
		expect(add.form.field('name').value).toBe('');
		expect(add.form.lookup).toBeNull();
		expect(add.barcode.loading).toBe(false);
	});

	it.each(starts)('%s drops a running check of a typed tag', async (_name, start) => {
		const holders = later<unknown>();
		mocks.holdersOf.mockReturnValue(holders.promise);
		const typed = add.assetTag.typed('44');
		start();
		holders.resolve({ holders: [{ id: 'i2', name: 'Drill', isLocation: false }] });
		await typed;
		expect(add.assetTag.notice).toBeNull();
		expect(add.form.field('assetTag').value).toBe('');
	});

	it.each(starts)('%s drops a scan still being looked up', async (_name, start) => {
		const holders = later<unknown>();
		mocks.holdersOf.mockReturnValue(holders.promise);
		void scanRouter.submit('001-044');
		await settle();
		start();
		holders.resolve({ holders: [] });
		await settle();
		expect(add.form.field('assetTag').value).toBe('');
		expect(messages().at(-1)).toContain('scan again');
	});

	it('a successful Print tag clears the notice too', async () => {
		mocks.print.mockImplementation(async (pairs: Promise<unknown>) => ({ pairs: await pairs }));
		await scan('002-500');
		expect(add.assetTag.notice).not.toBeNull();
		await add.printTag.print();
		expect(add.form.field('assetTag').value).toBe('001-281');
		expect(add.assetTag.notice).toBeNull();
	});

	it('a match that arrives after the save opens no sheet over the Saved card', async () => {
		const matches = later<unknown>();
		mocks.matchItems.mockReturnValue(matches.promise);
		await scan(EAN_A);
		await add.save();
		matches.resolve({ code: EAN_A, items: [{ id: 'i9', name: 'Pens', path: [] }] });
		await settle();
		expect(add.duplicates).toEqual([]);
	});

	it("an Undo toast from the last item's form leaves the next item alone", async () => {
		await scan(EAN_A);
		await scan(EAN_B);
		await add.save();
		await scan(LOCATION_B);
		mocks.toast.mock.calls.splice(
			mocks.toast.mock.calls.findIndex(([m]) => m.startsWith('Location:')),
			1
		);
		await tapUndo();
		expect(add.form.field('barcode').value).toBe('');
		expect(add.form.location?.id).toBe('b');
	});
});

describe('a scan while a question is open', () => {
	const candidate = {
		id: 'i9',
		name: 'Pens',
		assetId: null,
		thumbnailId: null,
		path: [],
		state: { status: 'home', loan: null },
		reasons: ['name'],
	};

	async function refusesScans(): Promise<void> {
		const form = add.form.snapshot();
		const candidates = $state.snapshot(add.duplicates);
		for (const raw of [EAN_B, '001-044', LOCATION_B]) {
			await scan(raw);
			expect(messages().at(-1)).toBe('Answer this first');
		}
		expect(add.form.snapshot()).toEqual(form);
		expect($state.snapshot(add.duplicates)).toEqual(candidates);
	}

	it('the duplicate sheet: nothing changes', async () => {
		mocks.likelyDuplicates.mockResolvedValue({ candidates: [candidate] });
		await add.save();
		expect(add.duplicates).toHaveLength(1);
		await refusesScans();
	});

	it('the checklist: nothing changes', async () => {
		mocks.getItem.mockResolvedValue({
			id: 'i9',
			assetId: null,
			fields: [],
			attachments: [],
			parent: null,
			state: { status: 'home', loan: null },
		});
		await add.thisIsIt.begin(candidate as never);
		expect(add.thisIsIt.open).toBe(true);
		await refusesScans();
	});

	it('a scan being looked up when the sheet opens is refused too', async () => {
		const holders = later<unknown>();
		mocks.holdersOf.mockReturnValue(holders.promise);
		void scanRouter.submit('001-044');
		await settle();
		mocks.likelyDuplicates.mockResolvedValue({ candidates: [candidate] });
		await add.save();
		holders.resolve({ holders: [] });
		await settle();
		expect(add.form.field('assetTag').value).toBe('');
		expect(messages().at(-1)).toBe('Answer this first');
	});

	it("a barcode match that arrives behind Save's sheet does not change its candidates", async () => {
		const matches = later<unknown>();
		mocks.matchItems.mockReturnValue(matches.promise);
		await scan(EAN_A);
		mocks.likelyDuplicates.mockResolvedValue({ candidates: [candidate] });
		await add.save();
		matches.resolve({ code: EAN_A, items: [{ id: 'i8', name: 'Other', path: [] }] });
		await settle();
		expect(add.duplicates.map((c) => c.id)).toEqual(['i9']);
	});
});

describe('a scan while saving', () => {
	it('is kept and starts the next item once the save is through', async () => {
		const answer = later<unknown>();
		mocks.quickAdd.mockReturnValue(answer.promise);
		const saving = add.save();
		await settle();
		await scan(EAN_A);
		expect(add.form.field('barcode').value).toBe('');
		answer.resolve(created());
		await saving;
		await settle();
		expect(add.phase).toBe('form');
		expect(add.form.field('barcode').value).toBe(EAN_A);
	});

	it('several are used in order: the tag on the saved item, the barcode on the next one', async () => {
		const answer = later<unknown>();
		mocks.quickAdd.mockReturnValue(answer.promise);
		const saving = add.save();
		await settle();
		await scan('001-044');
		await scan(EAN_A);
		answer.resolve(created());
		await saving;
		await settle();
		await settle();
		expect(mocks.putAssetId).toHaveBeenCalledWith('i1', '001-044');
		expect(add.form.field('assetTag').value).toBe('');
		expect(add.form.field('barcode').value).toBe(EAN_A);
	});

	it('a failed save drops it with a message', async () => {
		const answer = later<unknown>();
		mocks.quickAdd.mockReturnValue(answer.promise);
		const saving = add.save();
		await settle();
		await scan(EAN_A);
		answer.reject(new Error('offline'));
		await saving;
		await settle();
		expect(add.phase).toBe('form');
		expect(add.form.field('barcode').value).toBe('');
		expect(messages().at(-1)).toBe('The item was not saved: scan again afterwards');
	});

	it('a scan still being looked up when the save fails is dropped too', async () => {
		const answer = later<unknown>();
		const holders = later<unknown>();
		mocks.quickAdd.mockReturnValue(answer.promise);
		mocks.holdersOf.mockReturnValue(holders.promise);
		const saving = add.save();
		await settle();
		void scanRouter.submit('001-044');
		await settle();
		answer.reject(new Error('offline'));
		await saving;
		holders.resolve({ holders: [] });
		await settle();
		expect(add.form.field('assetTag').value).toBe('');
		expect(messages().at(-1)).toBe('The item was not saved: scan again afterwards');
	});

	it('a code the form cannot use is refused at once', async () => {
		const answer = later<unknown>();
		mocks.quickAdd.mockReturnValue(answer.promise);
		const saving = add.save();
		await settle();
		await scan('002-500');
		expect(messages().at(-1)).toBe('No tag 002-500 has been printed');
		answer.resolve(created());
		await saving;
		await settle();
		expect(add.phase).toBe('saved');
	});

	it('the tag that was just saved on the item is not taken for a spare one', async () => {
		add.form.set('assetTag', '001-044', 'scan');
		const answer = later<unknown>();
		mocks.quickAdd.mockReturnValue(answer.promise);
		const saving = add.save();
		await settle();
		await scan('001-044');
		mocks.holdersOf.mockResolvedValue({
			holders: [{ id: 'i1', name: 'Pen', isLocation: false }],
		});
		answer.resolve(created('001-044'));
		await saving;
		await settle();
		expect(add.phase).toBe('saved');
		expect(messages().at(-1)).toBe('Already on Pen');
	});

	it('kept during a photo Retry, it goes on the new form when Add another was tapped meanwhile', async () => {
		mocks.upload.mockRejectedValueOnce(new Error('boom'));
		add.photos.add([photo('a.jpg')]);
		await add.save();
		const upload = later<unknown>();
		mocks.upload.mockReturnValue(upload.promise);
		const retry = add.retryPhotos();
		add.addAnother();
		await scan(EAN_A);
		upload.resolve({});
		await retry;
		await settle();
		expect(add.form.field('barcode').value).toBe(EAN_A);
		expect(messages()).not.toContain('The item was not saved: scan again afterwards');
	});

	it('waits for a photo Retry on the Saved card as well', async () => {
		mocks.upload.mockRejectedValueOnce(new Error('boom'));
		add.photos.add([photo('a.jpg')]);
		await add.save();
		const upload = later<unknown>();
		mocks.upload.mockReturnValue(upload.promise);
		const retry = add.retryPhotos();
		await scan(EAN_A);
		expect(add.phase).toBe('saved');
		upload.resolve({});
		await retry;
		await settle();
		expect(add.phase).toBe('form');
		expect(add.form.field('barcode').value).toBe(EAN_A);
	});
});

describe('a scan during Save and photograph next (A21)', () => {
	async function during(raw: string[], assetId: string | null = null): Promise<void> {
		const answer = later<unknown>();
		mocks.quickAdd.mockReturnValue(answer.promise);
		expect(add.photographNext()).toBe(true);
		add.takeShot(photo('next.jpg'));
		await settle();
		for (const code of raw) await scan(code);
		answer.resolve(created(assetId));
		await vi.waitFor(() => expect(add.saving).toBe(false));
		await settle();
		await settle();
	}

	it('a spare tag goes on the saved item, which keeps the card; the shot waits', async () => {
		await during(['001-044']);
		expect(mocks.putAssetId).toHaveBeenCalledWith('i1', '001-044');
		expect(add.phase).toBe('saved');
		expect(add.saved?.assetId).toBe('001-044');
		add.addAnother();
		expect(add.form.field('assetTag').value).toBe('');
		expect(add.photos.items.map((p) => p.file.name)).toEqual(['next.jpg']);
	});

	it.each([
		['barcode', EAN_A, `Barcode ${EAN_A} was not added to Pen: add it on its item page`],
		['location', LOCATION_B, 'Pen is already saved: its location was not changed to Attic'],
	])('a %s is not carried to the next item', async (_, raw, message) => {
		await during([raw]);
		expect(messages()).toContain(message);
		expect(add.phase).toBe('saved');
		add.addAnother();
		expect(add.form.field('barcode').value).toBe('');
		expect(add.form.location?.id).toBe('a');
	});

	it('a second tag says the item has one', async () => {
		await during(['001-044', '001-045']);
		expect(mocks.putAssetId).toHaveBeenCalledOnce();
		expect(messages()).toContain('Tag 001-045 was not set: Pen already has a tag');
		expect(add.phase).toBe('saved');
	});

	it('a tag still being read when the next item starts says where it did not go', async () => {
		const holders = later<unknown>();
		const answer = later<unknown>();
		mocks.quickAdd.mockReturnValue(answer.promise);
		add.photographNext();
		await settle();
		mocks.holdersOf.mockReturnValue(holders.promise);
		void scanRouter.submit('001-044');
		await settle();
		answer.resolve(created());
		await vi.waitFor(() => expect(add.form.field('name').value).toBe(''));
		holders.resolve({ holders: [] });
		await settle();
		expect(messages().at(-1)).toBe('Not set on Pen: add it on its item page');
		expect(add.form.field('assetTag').value).toBe('');
	});
});

describe('what the open camera says about a scan', () => {
	const card = () => cameraResult.current;
	const holder = { id: 'i2', name: 'Drill', isLocation: false };

	beforeEach(() => cameraScan.open());
	afterEach(() => cameraScan.close());

	it('a spare tag is set, and the camera closes by itself', async () => {
		await scan('001-044');
		expect(add.form.field('assetTag').value).toBe('001-044');
		expect(cameraScan.mode).toBeNull();
		expect(messages()).toContain('Tag 001-044 set');
	});

	it('a location is set', async () => {
		await scan(LOCATION_B);
		expect(card()).toMatchObject({ tone: 'ok', text: 'Location: Attic' });
	});

	it('a known barcode: looking up, then the product', async () => {
		const answer = later<unknown>();
		mocks.lookup.mockReturnValue(answer.promise);
		await scan(EAN_A);
		expect(card()).toMatchObject({ tone: 'wait', text: `Looking up ${EAN_A}…` });
		answer.resolve(hit(EAN_A, 'Bosch drill'));
		await settle();
		expect(card()).toMatchObject({ tone: 'ok', text: 'Bosch drill found' });
	});

	it('an unknown barcode', async () => {
		mocks.lookup.mockResolvedValue({ code: EAN_A, status: 'miss', product: null });
		await scan(EAN_A);
		expect(card()).toMatchObject({
			tone: 'info',
			text: `Lookup found nothing. Barcode ${EAN_A} is set`,
		});
	});

	it('the barcode already on the form says what is known about it', async () => {
		mocks.lookup.mockResolvedValue(hit(EAN_A, 'Bosch drill'));
		await scan(EAN_A);
		await scan('001-044');
		cameraScan.open();
		await scan(EAN_A);
		expect(mocks.lookup).toHaveBeenCalledTimes(1);
		expect(card()).toMatchObject({ tone: 'ok', text: 'Bosch drill found' });
	});

	it.each([
		['held by an item', '001-050', 'Tag 001-050 is already on Drill'],
		['never printed', '002-500', 'No tag 002-500 has been printed'],
	])('a tag %s is refused with the reason', async (_name, tag, text) => {
		if (tag === '001-050') mocks.holdersOf.mockResolvedValue({ holders: [holder] });
		await scan(tag);
		expect(card()).toMatchObject({ tone: 'fail', text });
		expect(mocks.toast).not.toHaveBeenCalled();
	});

	it('a lookup that answers late leaves the result of a newer scan', async () => {
		const answer = later<unknown>();
		mocks.lookup.mockReturnValue(answer.promise);
		await scan(EAN_A);
		await scan(LOCATION_B);
		answer.resolve(hit(EAN_A, 'Bosch drill'));
		await settle();
		expect(add.form.lookup?.product?.title).toBe('Bosch drill');
		expect(card()).toMatchObject({ text: 'Location: Attic' });
	});

	it('a lookup dropped by Undo does not keep saying Looking up', async () => {
		await scan(EAN_A);
		// Like fetch: a dropped request rejects.
		mocks.lookup.mockImplementation(
			(_code: string, { signal }: { signal: AbortSignal }) =>
				new Promise((_, reject) =>
					signal.addEventListener('abort', () => reject(new Error('aborted')))
				)
		);
		await scan(EAN_B);
		await tapUndo();
		expect(card()).toMatchObject({ tone: 'info', text: `Barcode ${EAN_B} was taken off again` });
	});

	it('a possible duplicate closes the camera, so the sheet can be answered', async () => {
		mocks.matchItems.mockResolvedValue({
			code: EAN_A,
			items: [{ id: 'i2', name: 'Drill', assetId: null, thumbnailId: null, path: [] }],
		});
		expect(cameraScan.mode).toBe('continuous');
		await scan(EAN_A);
		expect(add.duplicates).toHaveLength(1);
		expect(cameraScan.mode).toBeNull();
	});

	it("Save's own duplicate question closes the camera too", async () => {
		mocks.likelyDuplicates.mockResolvedValue({ candidates: [{ id: 'i2', name: 'Pen' }] });
		await add.save();
		expect(add.asking).toBe(true);
		expect(cameraScan.mode).toBeNull();
	});

	it('on the Saved card: the tag went on the saved item; a refused write says why', async () => {
		await add.save();
		mocks.putAssetId.mockRejectedValueOnce(new Error('Asset ID 001-043 is already on item Saw'));
		await scan('001-043');
		expect(card()).toMatchObject({
			tone: 'fail',
			text: 'Asset ID 001-043 is already on item Saw',
		});
		await scan('001-044');
		expect(add.saved?.assetId).toBe('001-044');
		expect(cameraScan.mode).toBeNull();
		expect(messages()).toContain('Tag 001-044 set');
	});
});
