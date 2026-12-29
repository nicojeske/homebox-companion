/**
 * #213, Add item: values that stop Save (A7), the Saved card's Undo (A12), the draft question of
 * "Add here" (A15), the Undo words of One more (A19) and "Save and photograph next" (A21).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	quickAdd: vi.fn(),
	problems: vi.fn(),
	likelyDuplicates: vi.fn(),
	upload: vi.fn(),
	get: vi.fn(),
	remove: vi.fn(),
	moveAssetId: vi.fn(),
	putAssetId: vi.fn(),
	addQuantity: vi.fn(),
	undoState: vi.fn(),
	toast: vi.fn(),
	holdersOf: vi.fn(),
	restoreAssetId: vi.fn(),
}));
vi.mock('$lib/api/entities', () => ({ entities: { holdersOf: mocks.holdersOf, get: vi.fn() } }));
vi.mock('$lib/scan/lookup', () => ({ readNextTag: async () => 2000, lookupScan: vi.fn() }));
vi.mock('$lib/api/barcode', () => ({ barcode: { items: vi.fn(), lookup: vi.fn() } }));
vi.mock('$lib/api/items', () => ({
	items: {
		quickAdd: mocks.quickAdd,
		problems: mocks.problems,
		likelyDuplicates: mocks.likelyDuplicates,
		uploadAttachment: mocks.upload,
		get: mocks.get,
		delete: mocks.remove,
		moveAssetId: mocks.moveAssetId,
		putAssetId: mocks.putAssetId,
		restoreAssetId: mocks.restoreAssetId,
		addQuantity: mocks.addQuantity,
		undoState: mocks.undoState,
	},
}));
vi.mock('$lib/services/itemStateChange', async (original) => ({
	...(await original<typeof import('$lib/services/itemStateChange')>()),
	refreshAfterItemWrite: vi.fn(),
}));
vi.mock('$lib/stores/ui.svelte', () => ({ showToast: mocks.toast, dismissToast: vi.fn() }));
vi.mock('$lib/stores/locations.svelte', () => ({
	locationStore: {
		pathOf: (id: string) => ({ a: 'Basement › Shelf A', b: 'House › Attic' })[id],
		flatList: [],
	},
}));
vi.mock('$lib/utils/quickAddLocation', async (original) => ({
	...(await original<typeof import('$lib/utils/quickAddLocation')>()),
	saveLastLocation: vi.fn(),
	loadLastLocation: () => null,
}));

import type { DraftStore } from '$lib/services/quickAddDraftStore';
import { QuickAdd } from './quickAdd.svelte';

const draftStore: DraftStore = {
	load: async () => null,
	save: async () => true,
	clear: async () => {},
	summary: async () => null,
};
const photo = (name: string) => new File(['x'], name, { type: 'image/jpeg' });
const settle = () => new Promise((r) => setTimeout(r, 0));
const messages = () => mocks.toast.mock.calls.map(([message]) => message as string);

function ready(): QuickAdd {
	const add = new QuickAdd(draftStore);
	add.form.type('name', 'Kabel');
	add.form.setLocation({ id: 'a', path: 'Basement › Shelf A' }, null);
	return add;
}

beforeEach(() => {
	vi.clearAllMocks();
	mocks.quickAdd.mockResolvedValue({
		item: { id: 'i1', name: 'Kabel', assetId: null },
		movedFrom: null,
	});
	mocks.problems.mockResolvedValue({ problems: [] });
	mocks.likelyDuplicates.mockResolvedValue({ candidates: [] });
	mocks.upload.mockResolvedValue({});
	mocks.get.mockResolvedValue({ updatedAt: 't1', attachments: [] });
	mocks.remove.mockResolvedValue({});
	mocks.moveAssetId.mockResolvedValue({});
	mocks.holdersOf.mockImplementation(async (assetId: string) => ({ assetId, holders: [] }));
	mocks.putAssetId.mockResolvedValue({
		assetId: '000-101',
		previousAssetId: 0,
		previousSharedWith: [],
	});
});

describe('a typed value that cannot be saved (A7)', () => {
	it.each([
		['quantity', '0'],
		['quantity', '1.5'],
		['quantity', '-2'],
		['price', 'abc'],
		['price', '-1'],
	] as const)('%s "%s" stops Save', async (name, value) => {
		const add = ready();
		add.form.type(name, value);
		await add.save();
		expect(add.fault).toBe(name);
		expect(mocks.quickAdd).not.toHaveBeenCalled();
		expect(add.photographNext()).toBe(false);
	});

	it.each([
		['quantity', '3'],
		['quantity', ''],
		['price', '4,50'],
		['price', '0'],
	] as const)('%s "%s" is fine', (name, value) => {
		const add = ready();
		add.form.type(name, value);
		expect(add.fault).toBeNull();
	});
});

describe('Undo on the Saved card (A12)', () => {
	async function saved(add = ready()): Promise<QuickAdd> {
		add.photos.add([photo('a.jpg')]);
		await add.save();
		await settle();
		return add;
	}

	it('deletes the item and brings the draft back, photo included', async () => {
		const add = await saved();
		expect(add.saved?.undoable).toBe(true);
		await add.savedCard.undo();
		expect(mocks.remove).toHaveBeenCalledExactlyOnceWith('i1');
		expect(add.phase).toBe('form');
		expect(add.form.field('name').value).toBe('Kabel');
		expect(add.photos.items.map((p) => p.file.name)).toEqual(['a.jpg']);
	});

	it.each([
		['fields', { updatedAt: 't2', attachments: [] }],
		['photos', { updatedAt: 't1', attachments: [{ id: 'x' }] }],
	])('leaves an item whose %s were changed elsewhere', async (_, now) => {
		const add = await saved();
		mocks.get.mockResolvedValue(now);
		await add.savedCard.undo();
		expect(mocks.remove).not.toHaveBeenCalled();
		expect(add.saved?.undoable).toBe(false);
		expect(messages().at(-1)).toContain('was changed since it was saved');
	});

	it("still works after the card's own tag write", async () => {
		const add = await saved();
		let stamp = 't1';
		mocks.get.mockImplementation(async () => ({ updatedAt: stamp, attachments: [] }));
		mocks.putAssetId.mockImplementation(async () => {
			stamp = 't2';
			return { assetId: '000-101', previousAssetId: 0, previousSharedWith: [] };
		});
		await add.savedCard.putTag('000-101');
		await add.savedCard.undo();
		expect(mocks.remove).toHaveBeenCalledOnce();
	});

	it('gives a moved tag back first', async () => {
		mocks.quickAdd.mockResolvedValue({
			item: { id: 'i1', name: 'Kabel', assetId: '000-101' },
			movedFrom: { id: 'old', name: 'Drill', isLocation: false },
		});
		const add = await saved();
		await add.savedCard.undo();
		expect(mocks.moveAssetId).toHaveBeenCalledExactlyOnceWith('000-101', 'old');
		expect(mocks.remove).toHaveBeenCalledOnce();
	});
});

describe('Save and photograph next (A21)', () => {
	it('saves and starts the next item with the shot, the location kept', async () => {
		const add = ready();
		add.photos.add([photo('a.jpg')]);
		expect(add.photographNext()).toBe(true);
		add.takeShot(photo('next.jpg'));
		await vi.waitFor(() => expect(add.form.field('name').value).toBe(''));
		expect(add.phase).toBe('form');
		expect(add.form.location?.id).toBe('a');
		expect(mocks.upload).toHaveBeenCalledTimes(1);
		expect(add.photos.items.map((p) => p.file.name)).toEqual(['next.jpg']);
		expect(messages()).toContain('Saved Kabel');
	});

	it('puts a shot that comes after the save on the new form', async () => {
		const add = ready();
		add.photographNext();
		await vi.waitFor(() => expect(add.form.field('name').value).toBe(''));
		add.takeShot(photo('next.jpg'));
		expect(add.photos.items.map((p) => p.file.name)).toEqual(['next.jpg']);
	});

	it('keeps the item when the save fails; the shot waits for the one after it', async () => {
		mocks.quickAdd.mockRejectedValueOnce(new Error('No connection'));
		const add = ready();
		add.photos.add([photo('a.jpg')]);
		add.photographNext();
		await vi.waitFor(() => expect(add.error).toBe('No connection'));
		add.takeShot(photo('next.jpg'));
		expect(add.form.field('name').value).toBe('Kabel');
		expect(add.photos.items.map((p) => p.file.name)).toEqual(['a.jpg']);
		await add.save();
		add.addAnother();
		expect(add.photos.items.map((p) => p.file.name)).toEqual(['next.jpg']);
	});

	it('carries the wish through the duplicate question', async () => {
		mocks.likelyDuplicates.mockResolvedValue({ candidates: [{ id: 'i2', name: 'Kabel' }] });
		const add = ready();
		add.photographNext();
		await vi.waitFor(() => expect(add.duplicates).toHaveLength(1));
		add.takeShot(photo('next.jpg'));
		expect(add.photos.items).toEqual([]);
		await add.saveAnother();
		expect(add.phase).toBe('form');
		expect(add.photos.items.map((p) => p.file.name)).toEqual(['next.jpg']);
	});

	it('shows the card when a photo did not upload, the shot kept', async () => {
		mocks.upload.mockRejectedValueOnce(new Error('boom'));
		const add = ready();
		add.photos.add([photo('a.jpg')]);
		add.photographNext();
		add.takeShot(photo('next.jpg'));
		await vi.waitFor(() => expect(add.phase).toBe('saved'));
		add.addAnother();
		expect(add.photos.items.map((p) => p.file.name)).toEqual(['next.jpg']);
	});
});

describe('the question a preset asks while a draft waits (A15)', () => {
	it('names the draft, its location and the new one', () => {
		const add = ready();
		add.open({ location: 'b' });
		expect(add.pendingChoice).toEqual({
			draft: 'Draft: Kabel (Basement › Shelf A)',
			add: 'Move it to Attic',
			fresh: 'Start new in Attic',
		});
	});

	it('does not offer to move a draft that is already there', () => {
		const add = ready();
		add.open({ location: 'a' });
		expect(add.pendingChoice?.add).toBe('Continue it');
	});
});

describe('the Undo of One more of these (A19)', () => {
	it('says what the quantity is back to', async () => {
		mocks.addQuantity.mockResolvedValue({
			message: 'Now 2 of Drill',
			undo: { before: { fields: {}, entity: { quantity: 1 } }, after: {} },
			state: {},
		});
		const add = ready();
		await add.oneMore.choose({ id: 'd', name: 'Drill' } as never);
		await mocks.toast.mock.calls.at(-1)![3].action.run();
		expect(messages().at(-1)).toBe('Back to 1 of Drill');
	});
});

describe('a typed tag that Save waited for (G4)', () => {
	const drill = { id: 'd', name: 'Drill', isLocation: false };

	it.each([
		['held', '000-101', [drill]],
		['never printed', '002-500', []],
		['not a number', 'abc', []],
	])('stops Save when it is %s, once', async (_, typed, holders) => {
		mocks.holdersOf.mockImplementation(async (assetId: string) => ({ assetId, holders }));
		const add = ready();
		// The blur of the tap on Save, then the Save itself.
		const checking = add.assetTag.typed(typed);
		await add.save();
		await checking;
		expect(mocks.quickAdd).not.toHaveBeenCalled();
		expect(add.tagStopped).toBe(true);
		expect(add.assetTag.notice).not.toBeNull();
		expect(add.error).toBe('Check the Asset tag, then save again');
		// Seen now: the next Save goes on.
		await add.save();
		expect(mocks.quickAdd).toHaveBeenCalledOnce();
		expect(add.tagStopped).toBe(false);
	});

	it('does not open the camera over a refusal', () => {
		const add = ready();
		void add.assetTag.typed('abc');
		expect(add.photographNext()).toBe(false);
		expect(add.tagStopped).toBe(true);
		expect(mocks.quickAdd).not.toHaveBeenCalled();
	});

	it('saves with a spare one', async () => {
		const add = ready();
		void add.assetTag.typed('101');
		await add.save();
		expect(mocks.quickAdd.mock.calls[0][0].assetId).toBe('000-101');
	});
});

describe('Undo keeps what was added on the card (A12)', () => {
	it('brings back the card photo and tag', async () => {
		const add = ready();
		await add.save();
		await settle();
		await add.savedCard.addPhotos([photo('card.jpg')]);
		await add.savedCard.putTag('000-101');
		await add.savedCard.undo();
		expect(add.phase).toBe('form');
		expect(add.photos.items.map((p) => p.file.name)).toEqual(['card.jpg']);
		expect(add.form.field('assetTag')).toMatchObject({ value: '000-101', source: 'scan' });
	});

	it("leaves off a tag its toast's Undo took back", async () => {
		const add = ready();
		await add.save();
		await settle();
		await add.savedCard.putTag('000-101');
		await mocks.toast.mock.calls.at(-1)![3].action.run();
		await settle();
		await add.savedCard.undo();
		expect(add.form.field('assetTag').value).toBe('');
	});

	it('can be tried again after the delete failed with a moved tag given back', async () => {
		mocks.quickAdd.mockResolvedValue({
			item: { id: 'i1', name: 'Kabel', assetId: '000-101' },
			movedFrom: { id: 'old', name: 'Drill', isLocation: false },
		});
		let stamp = 't1';
		mocks.get.mockImplementation(async () => ({ updatedAt: stamp, attachments: [] }));
		mocks.moveAssetId.mockImplementation(async () => {
			stamp = 't2';
		});
		mocks.remove.mockRejectedValueOnce(new Error('No connection'));
		const add = ready();
		add.form.set('assetTag', '000-101', 'scan');
		add.form.setMoveFrom({ id: 'old', name: 'Drill', isLocation: false });
		await add.save();
		await settle();
		await add.savedCard.undo();
		expect(add.saved).toMatchObject({ assetId: null, undoable: true });
		await add.savedCard.undo();
		expect(mocks.moveAssetId).toHaveBeenCalledOnce();
		expect(mocks.remove).toHaveBeenCalledTimes(2);
		expect(add.phase).toBe('form');
		expect(add.form.moveFrom?.id).toBe('old');
	});
});
