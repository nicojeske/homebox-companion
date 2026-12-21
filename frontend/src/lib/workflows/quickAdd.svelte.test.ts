import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	quickAdd: vi.fn(),
	problems: vi.fn(),
	upload: vi.fn(),
	pathOf: vi.fn(),
	saveLast: vi.fn(),
	loadLast: vi.fn(),
}));
vi.mock('$lib/api/items', () => ({
	items: {
		quickAdd: mocks.quickAdd,
		problems: mocks.problems,
		uploadAttachment: mocks.upload,
	},
}));
vi.mock('$lib/stores/locations.svelte', () => ({ locationStore: { pathOf: mocks.pathOf } }));
vi.mock('$lib/utils/quickAddLocation', async (importOriginal) => ({
	...(await importOriginal<typeof import('$lib/utils/quickAddLocation')>()),
	saveLastLocation: mocks.saveLast,
	loadLastLocation: mocks.loadLast,
}));

import { QuickAdd } from './quickAdd.svelte';

const paths: Record<string, string> = { a: 'Garage › Shelf A', b: 'Attic' };

beforeEach(() => {
	Object.values(mocks).forEach((m) => m.mockReset());
	mocks.pathOf.mockImplementation((id: string) => paths[id]);
	mocks.loadLast.mockReturnValue(null);
});

describe('QuickAdd: opening', () => {
	it('presets the location from ?location= with the From location page chip', () => {
		const add = new QuickAdd();
		add.open({ location: 'a' });
		expect(add.form.location).toEqual({
			id: 'a',
			path: 'Garage › Shelf A',
			source: 'locationPage',
		});
	});

	it('else uses the last location used, chip Last used', () => {
		mocks.loadLast.mockReturnValue('b');
		const add = new QuickAdd();
		add.open({ location: null });
		expect(add.form.location).toEqual({ id: 'b', path: 'Attic', source: 'lastUsed' });
	});

	it('drops a remembered location that no longer exists', () => {
		mocks.loadLast.mockReturnValue('deleted');
		const add = new QuickAdd();
		add.open({ location: null });
		expect(add.form.location).toBeNull();
	});

	it('does not replace a location already on the form', () => {
		const add = new QuickAdd();
		add.form.setLocation({ id: 'b', path: 'Attic' }, null);
		add.open({ location: 'a' });
		expect(add.form.location?.id).toBe('b');
	});
});

function ready(): QuickAdd {
	const add = new QuickAdd();
	add.form.type('name', 'Kabel');
	add.form.setLocation({ id: 'a', path: 'Garage › Shelf A' }, null);
	return add;
}

describe('QuickAdd: save', () => {
	it('sends the form, remembers the location and shows the confirmation with the hints', async () => {
		mocks.quickAdd.mockResolvedValue({
			item: { id: 'i1', name: 'Kabel', assetId: '000-007' },
			movedFrom: null,
		});
		mocks.problems.mockResolvedValue({ problems: ['no_photo', 'not_tagged', 'vague_name'] });
		const add = ready();

		await add.save();

		expect(mocks.quickAdd).toHaveBeenCalledWith(
			{ name: 'Kabel', locationId: 'a', quantity: 1, tagIds: [] },
			undefined
		);
		expect(mocks.saveLast).toHaveBeenCalledWith('a');
		expect(add.phase).toBe('saved');
		expect(add.saved).toEqual({
			id: 'i1',
			name: 'Kabel',
			path: 'Garage › Shelf A',
			assetId: '000-007',
			problems: ['no_photo', 'not_tagged', 'vague_name'],
		});
		expect(add.error).toBeNull();
	});

	it('still confirms when the hints cannot be read', async () => {
		mocks.quickAdd.mockResolvedValue({
			item: { id: 'i1', name: 'Kabel', assetId: null },
			movedFrom: null,
		});
		mocks.problems.mockRejectedValue(new Error('index down'));
		const add = ready();
		await add.save();
		expect(add.phase).toBe('saved');
		expect(add.saved?.problems).toEqual([]);
	});

	it('keeps the form and shows the error when the save fails', async () => {
		mocks.quickAdd.mockRejectedValue(new Error('Homebox is down'));
		const add = ready();
		await add.save();
		expect(add.phase).toBe('form');
		expect(add.error).toBe('Homebox is down');
		expect(add.form.field('name').value).toBe('Kabel');
		expect(add.saving).toBe(false);
		expect(mocks.saveLast).not.toHaveBeenCalled();
	});

	it('clears an earlier error on the next try', async () => {
		mocks.quickAdd.mockRejectedValueOnce(new Error('boom'));
		const add = ready();
		await add.save();
		mocks.quickAdd.mockResolvedValue({
			item: { id: 'i', name: 'Kabel', assetId: null },
			movedFrom: null,
		});
		mocks.problems.mockResolvedValue({ problems: [] });
		await add.save();
		expect(add.error).toBeNull();
	});

	it('does nothing while Name or Location is missing', async () => {
		const add = new QuickAdd();
		await add.save();
		expect(mocks.quickAdd).not.toHaveBeenCalled();
	});

	it('ignores a second save while one is running', async () => {
		let release!: (v: unknown) => void;
		mocks.quickAdd.mockReturnValue(new Promise((r) => (release = r)));
		mocks.problems.mockResolvedValue({ problems: [] });
		const add = ready();
		const first = add.save();
		await add.save();
		expect(mocks.quickAdd).toHaveBeenCalledTimes(1);
		release({ item: { id: 'i', name: 'Kabel', assetId: null }, movedFrom: null });
		await first;
	});
});

describe('QuickAdd: Add another', () => {
	it('clears the form, keeps the location as Last used and returns to the form', async () => {
		mocks.quickAdd.mockResolvedValue({
			item: { id: 'i', name: 'Kabel', assetId: null },
			movedFrom: null,
		});
		mocks.problems.mockResolvedValue({ problems: [] });
		const add = ready();
		await add.save();
		add.addAnother();
		expect(add.phase).toBe('form');
		expect(add.saved).toBeNull();
		expect(add.form.field('name').value).toBe('');
		expect(add.form.location).toEqual({ id: 'a', path: 'Garage › Shelf A', source: 'lastUsed' });
	});
});

const photo = (name: string) => new File(['x'], name, { type: 'image/jpeg' });

function savedOk() {
	mocks.quickAdd.mockResolvedValue({
		item: { id: 'i1', name: 'Kabel', assetId: null },
		movedFrom: null,
	});
	mocks.problems.mockResolvedValue({ problems: [] });
}

describe('QuickAdd: photos', () => {
	it('uploads the photos to the new item, primary first, then reads the hints', async () => {
		savedOk();
		mocks.upload.mockResolvedValue({});
		const add = ready();
		add.photos.add([photo('a.jpg'), photo('b.jpg')]);
		add.photos.makePrimary(add.photos.items[1].id);
		await add.save();
		expect(mocks.upload.mock.calls.map(([id, f]) => [id, f.name])).toEqual([
			['i1', 'b.jpg'],
			['i1', 'a.jpg'],
		]);
		expect(mocks.problems.mock.invocationCallOrder[0]).toBeGreaterThan(
			mocks.upload.mock.invocationCallOrder[1]
		);
		expect(add.photoSummary).toEqual({ total: 2, failed: 0 });
		expect(add.photos.items).toEqual([]);
	});

	it('keeps the item when uploads fail and counts them; Retry uploads the failed ones', async () => {
		savedOk();
		mocks.upload.mockImplementation(async (_id: string, f: File) => {
			if (f.name !== 'a.jpg') throw new Error('boom');
		});
		const add = ready();
		add.photos.add([photo('a.jpg'), photo('b.jpg'), photo('c.jpg')]);
		await add.save();
		expect(add.phase).toBe('saved');
		expect(add.photoSummary).toEqual({ total: 3, failed: 2 });

		mocks.upload.mockResolvedValue({});
		mocks.problems.mockResolvedValue({ problems: ['not_tagged'] });
		await add.retryPhotos();
		expect(add.photoSummary).toEqual({ total: 3, failed: 0 });
		expect(add.saved?.problems).toEqual(['not_tagged']);
	});

	it('shows no summary when the item has no photos', async () => {
		savedOk();
		const add = ready();
		await add.save();
		expect(add.photoSummary).toEqual({ total: 0, failed: 0 });
		expect(mocks.upload).not.toHaveBeenCalled();
	});

	it('Add another discards the photos', async () => {
		savedOk();
		mocks.upload.mockRejectedValue(new Error('boom'));
		const add = ready();
		add.photos.add([photo('a.jpg')]);
		await add.save();
		add.addAnother();
		expect(add.photos.items).toEqual([]);
		expect(add.photoSummary).toEqual({ total: 0, failed: 0 });
	});
});
