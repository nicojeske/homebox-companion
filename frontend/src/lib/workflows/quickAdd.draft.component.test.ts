import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushSync } from 'svelte';

const mocks = vi.hoisted(() => ({
	quickAdd: vi.fn(),
	problems: vi.fn(),
	likelyDuplicates: vi.fn(),
	upload: vi.fn(),
	pathOf: vi.fn(),
	loadLast: vi.fn(),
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
	loadLastLocation: mocks.loadLast,
}));

import { QuickAdd } from './quickAdd.svelte';
import type { DraftStore, StoredDraft } from '$lib/services/quickAddDraftStore';

/** An in-memory stand-in for the IndexedDB store. */
function memoryStore(initial: StoredDraft | null = null) {
	const state = { draft: initial, saves: 0, clears: 0, ok: true };
	const store: DraftStore = {
		load: async () => state.draft,
		save: async (d) => {
			if (!state.ok) return false;
			state.saves++;
			state.draft = { ...structuredClone({ ...d, photos: [] }), photos: d.photos };
			return true;
		},
		clear: async () => {
			state.clears++;
			state.draft = null;
		},
		summary: async () => null,
	};
	return { state, store };
}

const photo = (name: string) => new File(['x'], name, { type: 'image/jpeg' });
const paths: Record<string, string> = { a: 'Garage › Shelf A', b: 'Attic' };
const DEBOUNCE = 600;

beforeEach(() => {
	vi.useFakeTimers();
	Object.values(mocks).forEach((m) => m.mockReset());
	mocks.pathOf.mockImplementation((id: string) => paths[id]);
	mocks.loadLast.mockReturnValue(null);
	mocks.likelyDuplicates.mockResolvedValue({ candidates: [] });
});
afterEach(() => vi.useRealTimers());

async function settle(): Promise<void> {
	flushSync();
	await vi.advanceTimersByTimeAsync(DEBOUNCE + 10);
}

describe('QuickAdd draft: saving as you type', () => {
	it('stores the form and photos after a pause, one write for a burst of typing', async () => {
		const { state, store } = memoryStore();
		const add = new QuickAdd(store);
		const stop = add.watchDraft();
		add.form.type('name', 'K');
		flushSync();
		add.form.type('name', 'Ka');
		add.photos.add([photo('1.jpg'), photo('2.jpg')]);
		flushSync();
		expect(add.draftStatus).toBe('saving');
		await settle();
		expect(state.saves).toBe(1);
		expect(state.draft?.form.fields.name.value).toBe('Ka');
		expect(state.draft?.photos.map((f) => f.name)).toEqual(['1.jpg', '2.jpg']);
		expect(add.draftStatus).toBe('saved');
		stop();
	});

	it('stores nothing for an empty form, and drops the draft when it is emptied again', async () => {
		const { state, store } = memoryStore();
		const add = new QuickAdd(store);
		const stop = add.watchDraft();
		flushSync();
		await settle();
		expect(state.saves).toBe(0);
		expect(add.draftStatus).toBe('none');
		add.form.type('name', 'Kabel');
		await settle();
		expect(state.draft).not.toBeNull();
		add.form.type('name', '');
		await settle();
		expect(state.draft).toBeNull();
		expect(add.draftStatus).toBe('none');
		stop();
	});

	it('reports a draft that could not be written', async () => {
		const { state, store } = memoryStore();
		state.ok = false;
		const add = new QuickAdd(store);
		const stop = add.watchDraft();
		add.form.type('name', 'Kabel');
		await settle();
		expect(add.draftStatus).toBe('failed');
		stop();
	});

	it('flushDraft writes at once, for when the tab is hidden', async () => {
		const { state, store } = memoryStore();
		const add = new QuickAdd(store);
		const stop = add.watchDraft();
		add.form.type('name', 'Kabel');
		flushSync();
		await add.flushDraft();
		expect(state.draft?.form.fields.name.value).toBe('Kabel');
		stop();
	});

	it('does not write a draft while the confirmation card shows', async () => {
		mocks.quickAdd.mockResolvedValue({ item: { id: 'i', name: 'K', assetId: null } });
		mocks.problems.mockResolvedValue({ problems: [] });
		const { state, store } = memoryStore();
		const add = new QuickAdd(store);
		const stop = add.watchDraft();
		add.form.type('name', 'Kabel');
		add.form.setLocation({ id: 'a', path: paths.a }, null);
		await settle();
		await add.save();
		await settle();
		expect(state.draft).toBeNull();
		stop();
	});
});

describe('QuickAdd draft: restoring', () => {
	async function stored(): Promise<StoredDraft> {
		const { store, state } = memoryStore();
		const first = new QuickAdd(store);
		const stop = first.watchDraft();
		first.form.type('name', 'Kabel');
		first.form.setLocation({ id: 'a', path: paths.a }, 'scan');
		first.photos.add([photo('1.jpg')]);
		await settle();
		stop();
		return state.draft!;
	}

	it('brings back fields, location and photos and shows the draft banner', async () => {
		const { store } = memoryStore(await stored());
		const add = new QuickAdd(store);
		expect(await add.restoreDraft()).toBe(true);
		expect(add.form.field('name').value).toBe('Kabel');
		expect(add.form.location).toEqual({ id: 'a', path: paths.a, source: 'scan' });
		expect(add.photos.items.map((p) => p.file.name)).toEqual(['1.jpg']);
		expect(add.draftRestored).toBe(true);
		expect(add.draftStatus).toBe('saved');
	});

	it('does not rewrite a restored draft just by watching it (its time stays)', async () => {
		const { store, state } = memoryStore(await stored());
		const add = new QuickAdd(store);
		await add.restoreDraft();
		const stop = add.watchDraft();
		await settle();
		expect(state.saves).toBe(0);
		stop();
	});

	it('does nothing when no draft is stored', async () => {
		const { store } = memoryStore();
		const add = new QuickAdd(store);
		expect(await add.restoreDraft()).toBe(false);
		expect(add.draftRestored).toBe(false);
	});

	it('Discard clears the stored draft, the form and the banner', async () => {
		const { state, store } = memoryStore(await stored());
		const add = new QuickAdd(store);
		await add.restoreDraft();
		add.discardDraft();
		expect(state.draft).toBeNull();
		expect(add.draftRestored).toBe(false);
		expect(add.form.hasSomethingToKeep).toBe(false);
		expect(add.photos.items).toEqual([]);
	});

	it('a successful Save clears the stored draft', async () => {
		mocks.quickAdd.mockResolvedValue({ item: { id: 'i', name: 'Kabel', assetId: null } });
		mocks.problems.mockResolvedValue({ problems: [] });
		const { state, store } = memoryStore(await stored());
		const add = new QuickAdd(store);
		await add.restoreDraft();
		await add.save();
		expect(add.phase).toBe('saved');
		expect(state.draft).toBeNull();
		expect(add.draftRestored).toBe(false);
	});

	it('a failed Save keeps the stored draft', async () => {
		mocks.quickAdd.mockRejectedValue(new Error('down'));
		const { state, store } = memoryStore(await stored());
		const add = new QuickAdd(store);
		await add.restoreDraft();
		await add.save();
		expect(state.draft).not.toBeNull();
	});
});

describe('QuickAdd draft: a preset way in while a draft exists', () => {
	async function withDraft() {
		const { store, state } = memoryStore();
		const add = new QuickAdd(store);
		const stop = add.watchDraft();
		add.form.type('name', 'Kabel');
		add.form.setLocation({ id: 'b', path: paths.b }, 'scan');
		await settle();
		return { add, state, stop };
	}

	it('applies at once when there is no draft', () => {
		const add = new QuickAdd(memoryStore().store);
		add.open({ location: 'a' });
		expect(add.pendingPreset).toBeNull();
		expect(add.form.location?.source).toBe('locationPage');
	});

	it('waits for a choice when a draft exists, changing nothing yet', async () => {
		const { add } = await withDraft();
		add.open({ location: 'a' });
		expect(add.pendingPreset).toEqual({ param: 'location', value: 'a' });
		expect(add.form.location?.id).toBe('b');
	});

	it('Add to current draft with the location the draft has names it once', async () => {
		const { add } = await withDraft();
		add.open({ location: 'b' });
		expect(add.addToDraft()?.message).toBe('Location: Attic');
	});

	it('Add to current draft applies it as a scan would and returns a message with Undo', async () => {
		const { add } = await withDraft();
		add.open({ location: 'a' });
		const applied = add.addToDraft();
		expect(add.form.location).toEqual({ id: 'a', path: paths.a, source: 'locationPage' });
		expect(applied?.message).toBe('Location: Attic → Garage › Shelf A');
		expect(add.pendingPreset).toBeNull();
		applied?.undo();
		expect(add.form.location).toEqual({ id: 'b', path: paths.b, source: 'scan' });
		expect(add.form.field('name').value).toBe('Kabel');
	});

	it('Start new discards the draft, then applies the preset', async () => {
		const { add, state } = await withDraft();
		add.open({ location: 'a' });
		add.startNew();
		expect(state.draft).toBeNull();
		expect(add.form.field('name').value).toBe('');
		expect(add.form.location).toEqual({ id: 'a', path: paths.a, source: 'locationPage' });
		expect(add.pendingPreset).toBeNull();
	});

	it('a preset naming a location that does not exist is not offered', async () => {
		const { add } = await withDraft();
		add.open({ location: 'gone' });
		expect(add.pendingPreset).toBeNull();
	});
});

describe('QuickAdd draft: only a location', () => {
	/** A draft where nothing but a location was picked. */
	async function locationOnly() {
		const { store, state } = memoryStore();
		const first = new QuickAdd(store);
		const stop = first.watchDraft();
		first.form.setLocation({ id: 'b', path: paths.b }, null);
		await settle();
		stop();
		return { store, state };
	}

	it('is stored and filled in next time, without the banner', async () => {
		const { store, state } = await locationOnly();
		expect(state.draft?.form.location?.id).toBe('b');
		const add = new QuickAdd(store);
		await add.restoreDraft();
		add.open({});
		expect(add.form.location?.id).toBe('b');
		expect(add.draftRestored).toBe(false);
		expect(add.hasContent).toBe(false);
	});

	it('is left alone by a restore when picked in this session', async () => {
		const { store } = await locationOnly();
		const add = new QuickAdd(store);
		add.form.setLocation({ id: 'a', path: paths.a }, null);
		expect(await add.restoreDraft()).toBe(false);
		expect(add.form.location?.id).toBe('a');
	});

	it("lets a link's location win without asking, and stores it", async () => {
		const { store, state } = await locationOnly();
		const add = new QuickAdd(store);
		await add.restoreDraft();
		add.open({ location: 'a' });
		expect(add.pendingPreset).toBeNull();
		expect(add.form.location?.id).toBe('a');
		const stop = add.watchDraft();
		await settle();
		expect(state.draft?.form.location?.id).toBe('a');
		stop();
	});

	it('takes a scanned tag from a link without asking', async () => {
		const { store } = await locationOnly();
		const add = new QuickAdd(store);
		await add.restoreDraft();
		add.open({ tag: '001-312' });
		expect(add.pendingPreset).toBeNull();
		expect(add.form.field('assetTag').value).toBe('001-312');
		expect(add.form.location?.id).toBe('b');
	});

	it('asks as before once a photo is on it', async () => {
		const { store } = await locationOnly();
		const add = new QuickAdd(store);
		await add.restoreDraft();
		add.photos.add([photo('1.jpg')]);
		add.open({ location: 'a' });
		expect(add.pendingPreset).toEqual({ param: 'location', value: 'a' });
	});
});

describe('QuickAdd draft: which photos the AI read', () => {
	it('is stored with the draft and comes back; an older draft counts as read', async () => {
		const { state, store } = memoryStore();
		const add = new QuickAdd(store);
		add.photos.add([photo('1.jpg'), photo('2.jpg')]);
		add.photos.markRead([add.photos.items[0].id]);
		await add.flushDraft();
		expect(state.draft?.photosRead).toEqual([true, false]);

		const again = new QuickAdd(store);
		await again.restoreDraft();
		expect(again.ai.unread).toBe(true);
		expect(again.photos.readSnapshot()).toEqual([true, false]);

		delete state.draft!.photosRead;
		const older = new QuickAdd(store);
		await older.restoreDraft();
		expect(older.ai.unread).toBe(false);
	});
});
