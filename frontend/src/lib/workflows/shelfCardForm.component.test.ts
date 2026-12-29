import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushSync } from 'svelte';

const mocks = vi.hoisted(() => ({
	detect: vi.fn(),
	correct: vi.fn(),
	fetchTags: vi.fn(),
	toast: vi.fn(),
	dismiss: vi.fn(),
	holdersOf: vi.fn(),
	lookup: vi.fn(),
}));
vi.mock('$lib/api/vision', () => ({
	vision: { detect: mocks.detect, correct: mocks.correct },
}));
vi.mock('$lib/stores/ui.svelte', () => ({
	showToast: mocks.toast,
	dismissToast: mocks.dismiss,
}));
vi.mock('$lib/api/entities', () => ({
	entities: { get: vi.fn(), holdersOf: mocks.holdersOf },
}));
vi.mock('$lib/api/barcode', () => ({
	barcode: { items: async () => ({ items: [] }), lookup: mocks.lookup },
}));
vi.mock('$lib/stores/tags.svelte', () => ({
	tagStore: { tags: [{ id: 't1', name: 'Pens' }], fetchTags: mocks.fetchTags },
}));
vi.mock('$lib/stores/locations.svelte', () => ({ locationStore: { pathOf: () => 'Garage' } }));

import type { ShelfCardRecord } from '$lib/services/shelfSessionStore';
import { QuickAddForm, type FormSnapshot } from './quickAddForm.svelte';
import { CardFormSession, cardFormFor, type CardFormDeps } from './shelfCardForm.svelte';
import type { ShelfSession } from './shelfSession.svelte';
import { parseScannedCode } from '$lib/utils/scanCode';

const blob = () => new Blob(['x'], { type: 'image/jpeg' });
const file = (name: string) => new File(['y'], name, { type: 'image/jpeg' });
const tick = () => new Promise((r) => setTimeout(r, 0));

function makeCard(name = 'Stabilo', photoIds = ['a', 'b']): ShelfCardRecord {
	const form = new QuickAddForm();
	form.setLocation({ id: 'shelf', path: 'Garage' }, null);
	if (name) form.type('name', name);
	return { id: 'c1', tileId: 't', form: form.snapshot(), photoIds };
}

function setup(over: Partial<CardFormDeps> = {}, card = makeCard()) {
	let nextId = 0;
	const commits: {
		form?: unknown;
		photoIds?: string[];
		crop?: unknown;
		customFields?: unknown;
	}[] = [];
	const splits: ShelfCardRecord[][] = [];
	const removed: string[][] = [];
	const deps: CardFormDeps = {
		card,
		kind: 'one',
		shelf: () => ({ id: 'shelf', path: 'Garage' }),
		photos: {
			load: async () => blob(),
			add: async () => `new${nextId++}`,
			remove: async (ids) => {
				removed.push(ids);
			},
			owns: (id) => id.startsWith('new'),
		},
		commit: (patch) => commits.push(patch),
		split: (cards) => splits.push(cards),
		...over,
	};
	const session = new CardFormSession(deps);
	return { session, commits, removed, splits };
}

beforeEach(() => {
	mocks.detect.mockReset().mockResolvedValue({
		items: [{ name: 'Other', quantity: 1, tag_ids: [], suggested_tags: ['Pens', 'Stationery'] }],
		message: '',
		compressed_images: [],
	});
	mocks.correct.mockReset();
	mocks.fetchTags.mockReset().mockResolvedValue([{ id: 't1', name: 'Pens' }]);
	mocks.toast.mockReset();
	mocks.dismiss.mockReset();
	mocks.holdersOf.mockReset().mockResolvedValue({ holders: [] });
	mocks.lookup.mockReset().mockRejectedValue(new Error('offline'));
});

describe('CardFormSession: opening', () => {
	it('puts the card in the form and its photos as Files, without running the AI', async () => {
		const { session } = setup();
		const stop = (await session.open(), session.watch());
		expect(session.ready).toBe(true);
		expect(session.form.field('name').value).toBe('Stabilo');
		expect(session.photos.items.map((p) => p.file.name)).toEqual(['a.jpg', 'b.jpg']);
		await tick();
		expect(mocks.detect).not.toHaveBeenCalled();
		stop();
	});

	it('puts the shelf location back when the card has none, and again when it is cleared', async () => {
		const card = makeCard();
		card.form.location = null;
		const { session } = setup({}, card);
		await session.open();
		const stop = session.watch();
		expect(session.form.location?.id).toBe('shelf');
		session.form.setLocation({ id: 'x', path: 'Attic' }, null);
		expect(session.form.location?.id).toBe('x');
		stop();
	});
});

describe('CardFormSession: edits apply as they are made', () => {
	it('commits the form after each change, not for opening it', async () => {
		const { session, commits } = setup();
		await session.open();
		const stop = session.watch();
		flushSync();
		expect(commits).toEqual([]);
		session.form.type('name', 'Stabilo Point');
		flushSync();
		expect(commits).toHaveLength(1);
		const form = commits[0].form as { fields: { name: { value: string } } };
		expect(form.fields.name.value).toBe('Stabilo Point');
		stop();
	});

	it('stores a close-up, runs the AI over all photos and commits the new photo ids', async () => {
		const { session, commits } = setup();
		await session.open();
		const stop = session.watch();
		session.photos.add([file('close.jpg')]);
		flushSync();
		await tick();
		await tick();
		expect(commits.findLast((c) => c.photoIds)?.photoIds).toEqual(['a', 'b', 'new0']);
		expect(mocks.detect).toHaveBeenCalledTimes(1);
		expect(mocks.detect.mock.calls[0][1].additionalImages).toHaveLength(2);
		stop();
	});

	it('removing a photo starts no AI run and drops only photos the card owns', async () => {
		const { session, commits, removed } = setup({}, makeCard('Stabilo', ['a', 'new9']));
		await session.open();
		const stop = session.watch();
		session.photos.remove(session.photos.items[1].id);
		flushSync();
		await tick();
		await tick();
		expect(commits.findLast((c) => c.photoIds)?.photoIds).toEqual(['a']);
		expect(removed).toEqual([['new9']]);
		expect(mocks.detect).not.toHaveBeenCalled();
		session.photos.remove(session.photos.items[0].id);
		flushSync();
		await tick();
		expect(removed).toEqual([['new9']]);
		stop();
	});

	it('Undo of a removed close-up stores it again and commits it', async () => {
		const { session, commits, removed } = setup({}, makeCard('Stabilo', ['a', 'new9']));
		await session.open();
		const stop = session.watch();
		const gone = session.photos.items[1];
		session.photos.remove(gone.id);
		flushSync();
		await tick();
		await tick();
		expect(removed).toEqual([['new9']]);
		session.photos.restore([session.photos.items[0].file, gone.file]);
		flushSync();
		await tick();
		await tick();
		expect(commits.findLast((c) => c.photoIds)?.photoIds).toEqual(['a', 'new0']);
		stop();
	});

	it('merges the AI answer: fills empty fields, pills the others, Tags by Quick-add rule', async () => {
		const { session } = setup();
		await session.open();
		const stop = session.watch();
		session.photos.add([file('close.jpg')]);
		flushSync();
		await tick();
		await tick();
		await tick();
		expect(session.form.field('name').value).toBe('Stabilo');
		expect(session.form.field('name').pills).toEqual([{ source: 'ai', value: 'Other' }]);
		expect(session.form.tags.map((t) => t.name)).toEqual(['Pens']);
		expect(session.form.tagOffers).toEqual(['Stationery']);
		stop();
	});

	it('make primary reorders the photo ids without another AI run', async () => {
		const { session, commits } = setup();
		await session.open();
		const stop = session.watch();
		session.photos.makePrimary(session.photos.items[1].id);
		flushSync();
		await tick();
		expect(commits.findLast((c) => c.photoIds)?.photoIds).toEqual(['b', 'a']);
		expect(mocks.detect).not.toHaveBeenCalled();
		stop();
	});
});

describe('CardFormSession: several things', () => {
	it('sends the current name and description as context', async () => {
		const card = makeCard('Hinge');
		card.form.fields.description.value = 'brass, 40 mm';
		const { session } = setup({ kind: 'several' }, card);
		await session.open();
		const stop = session.watch();
		session.photos.add([file('close.jpg')]);
		flushSync();
		await tick();
		const instructions = mocks.detect.mock.calls[0][1].extraInstructions as string;
		expect(instructions).toContain('the item called "Hinge"');
		expect(instructions).toContain('brass, 40 mm');
		stop();
	});

	it('sends no card context for a one-thing card', async () => {
		const { session } = setup();
		await session.open();
		const stop = session.watch();
		session.photos.add([file('close.jpg')]);
		flushSync();
		await tick();
		expect(mocks.detect.mock.calls[0][1].extraInstructions).toBeUndefined();
		stop();
	});
});

describe('CardFormSession: leaving', () => {
	it('keeps the edits of a card without a name too', async () => {
		const { session, commits } = setup({}, makeCard(''));
		await session.open();
		session.form.type('description', 'brass');
		await session.finish();
		const form = commits.at(-1)?.form as FormSnapshot;
		expect(form.fields.name.value).toBe('');
		expect(form.fields.description.value).toBe('brass');
	});

	it('left before its photos were read, the card keeps them', async () => {
		const { session, commits } = setup();
		void session.open();
		await session.finish();
		session.close();
		await tick();
		expect(commits.some((c) => c.photoIds)).toBe(false);
	});

	it('a photo reading and a note still running stop: the card stays as it was left', async () => {
		let answer: (v: unknown) => void = () => {};
		mocks.correct.mockImplementation(() => new Promise((r) => (answer = r)));
		const { session, commits, splits } = setup();
		await session.open();
		session.watch();
		session.form.aiNote = 'two cables';
		const telling = session.tellAi();
		await vi.waitFor(() => expect(mocks.correct).toHaveBeenCalled());
		await session.finish();
		session.close();
		const before = commits.length;
		answer({ items: [{ name: 'Cable A' }, { name: 'Cable B' }], message: '' });
		expect(await telling).toBe('cancelled');
		expect(splits).toEqual([]);
		expect(commits).toHaveLength(before);
	});

	it('a split still being made when the card is left does not happen', async () => {
		mocks.correct.mockResolvedValue({
			items: [{ name: 'Cable A' }, { name: 'Cable B' }],
			message: '',
		});
		let tags: (v: unknown) => void = () => {};
		mocks.fetchTags.mockImplementation(() => new Promise((r) => (tags = r)));
		const { session, splits } = setup();
		await session.open();
		session.form.aiNote = 'two cables';
		const telling = session.tellAi();
		await vi.waitFor(() => expect(mocks.fetchTags).toHaveBeenCalled());
		session.close();
		mocks.fetchTags.mockResolvedValue([]);
		tags([]);
		await telling;
		expect(splits).toEqual([]);
		expect(session.gone).toBe(false);
	});

	it('a scan still being read when the card is left is refused, and its Undo toast goes', async () => {
		let holders: (v: unknown) => void = () => {};
		mocks.holdersOf.mockImplementationOnce(() => new Promise((r) => (holders = r)));
		mocks.toast.mockReturnValue(7);
		const { session } = setup();
		await session.open();
		await session.onCode({ kind: 'barcode', gtin: '4006381333931' } as never);
		await session.onCode({ kind: 'barcode', gtin: '5449000000996' } as never);
		expect(mocks.toast.mock.calls.at(-1)![3].action.label).toBe('Undo');
		const scanned = session.onCode({ kind: 'asset', assetId: '000-005' } as never);
		await vi.waitFor(() => expect(mocks.holdersOf).toHaveBeenCalled());
		session.close();
		expect(mocks.dismiss).toHaveBeenCalledWith(7);
		holders({ holders: [] });
		expect(await scanned).toBe(false);
		expect(session.form.field('assetTag').value).toBe('');
		expect(mocks.toast).toHaveBeenLastCalledWith(expect.stringMatching(/scan again/), 'warning');
	});

	it('a failed photo save is told once and never wedges the next ones', async () => {
		let calls = 0;
		const { session, commits } = setup({
			photos: {
				load: async () => blob(),
				add: async () => {
					if (calls++ === 0) throw new Error('disk full');
					return `new${calls}`;
				},
				remove: async () => {},
				owns: () => true,
			},
		});
		await session.open();
		const stop = session.watch();
		const first = file('one.jpg');
		session.photos.add([first]);
		flushSync();
		await tick();
		await tick();
		expect(mocks.toast).toHaveBeenCalledWith(expect.stringMatching(/photo/i), 'error');
		session.photos.add([file('two.jpg')]);
		flushSync();
		await tick();
		await tick();
		await session.finish();
		const last = commits.findLast((c) => c.photoIds)?.photoIds ?? [];
		expect(last.every((id) => !!id)).toBe(true);
		expect(last.length).toBeGreaterThanOrEqual(3);
		stop();
	});

	it('stores the form and waits for photos in flight when it finishes', async () => {
		const { session, commits } = setup();
		await session.open();
		const stop = session.watch();
		session.photos.add([file('close.jpg')]);
		await session.finish();
		expect(commits.some((c) => c.form)).toBe(true);
		expect(commits.findLast((c) => c.photoIds)?.photoIds).toEqual(['a', 'b', 'new0']);
		stop();
	});
});

const edit = {
	rotation: { quarterTurns: 1, straighten: 2.5 },
	crop: { x: 10, y: 20, width: 100, height: 200 },
};

describe('CardFormSession: the remembered crop', () => {
	/** Photos kept by id, so a test can tell which one came back. */
	function several(card = makeCard('Hinge', ['shelf', 'close'])) {
		const removed: string[] = [];
		let made = 0;
		const base = setup(
			{
				kind: 'several',
				shelfPhotoId: 'shelf',
				photos: {
					load: async (id) => new Blob([id], { type: 'image/jpeg' }),
					add: async () => `crop${++made}`,
					remove: async (ids) => void removed.push(...ids),
					owns: (id) => id.startsWith('crop'),
				},
			},
			card
		);
		return { ...base, removed };
	}
	const stored = (commits: { photoIds?: string[]; crop?: unknown }[]) => ({
		photoIds: commits.findLast((c) => c.photoIds)?.photoIds,
		crop: commits.findLast((c) => 'crop' in c)?.crop,
	});
	async function settled() {
		flushSync();
		await tick();
		await tick();
	}

	it('is there on a several-things card only', () => {
		expect(setup().session.crops).toBeNull();
		expect(several().session.crops).not.toBeNull();
	});

	it('a crop of the shelf photo takes its place, is stored with its edit, and keeps the tile photo', async () => {
		const { session, commits, removed } = several();
		await session.open();
		const stop = session.watch();
		const [shelf] = session.photos.items;
		expect(await session.crops!.source(shelf)).toEqual({ file: shelf.file, edit: null });
		session.crops!.save(shelf, file('crop.jpg'), edit);
		await settled();
		expect(stored(commits)).toEqual({
			photoIds: ['crop1', 'close'],
			crop: { originalId: 'shelf', photoId: 'crop1', edit },
		});
		expect(session.crops!.isCrop(session.photos.items[0])).toBe(true);
		expect(removed).toEqual([]);
		stop();
	});

	it('any other photo is cropped without being remembered', async () => {
		const { session, commits } = several();
		await session.open();
		const stop = session.watch();
		const close = session.photos.items[1];
		session.crops!.save(close, file('edited.jpg'), edit);
		await settled();
		expect(stored(commits)).toEqual({ photoIds: ['shelf', 'crop1'], crop: undefined });
		expect(session.crops!.isCrop(session.photos.items[1])).toBe(false);
		stop();
	});

	it('a stored crop reopens on the whole shelf photo at the last edit; cropping again replaces it', async () => {
		const card = makeCard('Hinge', ['crop0', 'close']);
		card.crop = { originalId: 'shelf', photoId: 'crop0', edit };
		const { session, commits, removed } = several(card);
		await session.open();
		const stop = session.watch();
		const [crop] = session.photos.items;
		const source = await session.crops!.source(crop);
		expect(await source!.file.text()).toBe('shelf');
		expect(source!.edit).toEqual(edit);
		const again = { ...edit, crop: { ...edit.crop, width: 50 } };
		session.crops!.save(crop, file('crop.jpg'), again);
		await settled();
		expect(stored(commits)).toEqual({
			photoIds: ['crop1', 'close'],
			crop: { originalId: 'shelf', photoId: 'crop1', edit: again },
		});
		expect(removed).toEqual(['crop0']);
		stop();
	});

	it('Use whole photo puts the shelf photo back and drops only the crop', async () => {
		const card = makeCard('Hinge', ['crop0', 'close']);
		card.crop = { originalId: 'shelf', photoId: 'crop0', edit };
		const { session, commits, removed } = several(card);
		await session.open();
		const stop = session.watch();
		const id = await session.crops!.useWhole(session.photos.items[0]);
		await settled();
		expect(session.photos.items[0].id).toBe(id);
		expect(stored(commits)).toEqual({ photoIds: ['shelf', 'close'], crop: null });
		expect(removed).toEqual(['crop0']);
		expect(session.crops!.isCrop(session.photos.items[0])).toBe(false);
		stop();
	});

	it('an old square crop still shows, reopens on the whole photo and can be undone', async () => {
		const card = makeCard('Hinge', ['crop0', 'close']);
		// As stored before #207.
		const transform = { scale: 1.5, rotation: 30, offsetX: 3, offsetY: 4, sourceImageIndex: 0 };
		card.crop = { originalId: 'shelf', photoId: 'crop0', transform } as ShelfCardRecord['crop'];
		const { session, commits } = several(card);
		await session.open();
		const stop = session.watch();
		const [crop] = session.photos.items;
		expect(await crop.file.text()).toBe('crop0');
		expect(session.crops!.isCrop(crop)).toBe(true);
		const source = await session.crops!.source(crop);
		expect(await source!.file.text()).toBe('shelf');
		expect(source!.edit).toBeNull();
		await session.crops!.useWhole(crop);
		await settled();
		expect(stored(commits)).toEqual({ photoIds: ['shelf', 'close'], crop: null });
		stop();
	});

	it('removing the crop photo forgets the crop', async () => {
		const card = makeCard('Hinge', ['crop0', 'close']);
		card.crop = { originalId: 'shelf', photoId: 'crop0', edit };
		const { session, commits } = several(card);
		await session.open();
		const stop = session.watch();
		session.photos.remove(session.photos.items[0].id);
		await settled();
		expect(stored(commits)).toEqual({ photoIds: ['close'], crop: null });
		stop();
	});
});

describe('CardFormSession: Tell the AI', () => {
	const answer = (over: object = {}) => ({
		name: 'Socket 10 mm',
		quantity: 1,
		description: 'Chrome socket',
		tag_ids: [],
		suggested_tags: ['Pens'],
		...over,
	});

	it('sends all the card photos and its fields', async () => {
		mocks.correct.mockResolvedValue({ items: [answer()], message: '' });
		const card = makeCard('Tool');
		card.form.fields.model.value = 'X1';
		const { session } = setup({}, card);
		await session.open();
		session.form.aiNote = "it's a 10 mm socket";
		expect(await session.tellAi()).toBe('applied');
		const [files, current, note, options] = mocks.correct.mock.calls[0];
		expect(files).toHaveLength(2);
		expect(current).toMatchObject({ name: 'Tool', model_number: 'X1', quantity: 1 });
		expect(note).toBe("it's a 10 mm socket");
		expect(options.singleItem).toBe(false);
	});

	it('keeps the note on the card and sends it with the next photo run', async () => {
		mocks.correct.mockResolvedValue({ items: [answer()], message: '' });
		const { session, commits } = setup();
		await session.open();
		const stop = session.watch();
		session.form.aiNote = "it's a 10 mm socket";
		await session.tellAi();
		expect(session.form.aiNote).toBe("it's a 10 mm socket");
		session.photos.add([file('c.jpg')]);
		await vi.waitFor(() => expect(mocks.detect).toHaveBeenCalled());
		expect(mocks.detect.mock.calls[0][1].extraInstructions).toContain("it's a 10 mm socket");
		await vi.waitFor(() =>
			expect(commits.some((c) => (c.form as FormSnapshot)?.aiNote === "it's a 10 mm socket")).toBe(
				true
			)
		);
		stop();
	});

	it('replaces fields that were not typed and pills the ones that were', async () => {
		mocks.correct.mockResolvedValue({ items: [answer()], message: '' });
		const card = makeCard('Tool');
		card.form.fields.description = { value: 'old AI text', source: 'ai', pills: [] };
		const { session } = setup({}, card);
		await session.open();
		session.form.aiNote = "it's a 10 mm socket";
		await session.tellAi();
		expect(session.form.field('name').value).toBe('Tool');
		expect(session.form.field('name').pills).toEqual([{ source: 'ai', value: 'Socket 10 mm' }]);
		expect(session.form.field('description').value).toBe('Chrome socket');
		expect(session.form.field('description').source).toBe('ai');
		expect(session.form.tags.map((t) => t.name)).toEqual(['Pens']);
	});

	it('replaces the card by one per item, nothing changed on the form, and leaves quietly', async () => {
		mocks.correct.mockResolvedValue({
			items: [answer({ name: 'Cable A' }), answer({ name: 'Cable B' })],
			message: '',
		});
		const { session, splits, commits } = setup();
		await session.open();
		session.form.aiNote = 'these are two cables';
		expect(await session.tellAi()).toBe('split');
		expect(splits).toHaveLength(1);
		expect(splits[0].map((c) => c.form.fields.name.value)).toEqual(['Cable A', 'Cable B']);
		expect(splits[0].map((c) => c.form.aiNote ?? '')).toEqual(['', '']);
		expect(splits[0].every((c) => c.photoIds.join() === 'a,b')).toBe(true);
		expect(commits.some((c) => c.form)).toBe(false);
		await session.finish();
	});

	it('names Tags and custom fields among the changes, each only when it changed', async () => {
		const custom = (value: string) =>
			answer({ name: null, description: null, custom_fields: { Colour: value, Size: 'M' } });
		mocks.correct.mockResolvedValueOnce({ items: [custom('Red')], message: '' });
		const { session, commits } = setup();
		await session.open();
		session.form.aiNote = 'x';
		await session.tellAi();
		expect(session.ai.statusText).toBe('Changed: Tags, Colour, Size');
		mocks.correct.mockResolvedValueOnce({ items: [custom('Blue')], message: '' });
		await session.tellAi();
		expect(session.ai.statusText).toBe('Changed: Colour');
		expect(commits.at(-1)).toMatchObject({ customFields: { Colour: 'Blue', Size: 'M' } });
		mocks.correct.mockResolvedValueOnce({ items: [custom('Blue')], message: '' });
		await session.tellAi();
		expect(session.ai.statusText).toBe('Nothing changed');
	});

	it('Cancel keeps the card as it was, and Retry after a failure sends the note again', async () => {
		mocks.correct.mockImplementationOnce(
			(_f, _i, _n, o: { signal: AbortSignal }) =>
				new Promise((_resolve, reject) =>
					o.signal.addEventListener('abort', () => reject(new DOMException('x', 'AbortError')))
				)
		);
		const { session, commits } = setup();
		await session.open();
		session.form.aiNote = 'x';
		const telling = session.tellAi();
		await vi.waitFor(() => expect(mocks.correct).toHaveBeenCalled());
		session.ai.cancel();
		expect(await telling).toBe('cancelled');
		expect(session.form.field('name').value).toBe('Stabilo');
		expect(commits).toEqual([]);
		mocks.correct.mockRejectedValueOnce(new Error('down'));
		await session.tellAi();
		mocks.correct.mockResolvedValueOnce({
			items: [answer({ custom_fields: { Colour: 'Red' } })],
			message: '',
		});
		expect(await session.ai.retry()).toBe('applied');
		expect(commits.at(-1)).toMatchObject({ customFields: { Colour: 'Red' } });
	});

	it('leaves the form alone when the call fails', async () => {
		mocks.correct.mockRejectedValue(new Error('down'));
		const { session, splits } = setup();
		await session.open();
		session.form.aiNote = 'x';
		expect(await session.tellAi()).toBe('failed');
		expect(session.form.field('name').value).toBe('Stabilo');
		expect(splits).toEqual([]);
		expect(session.ai.telling).toBe(false);
	});
});

describe('CardFormSession: Print tag', () => {
	it('is there while the card has no number and gone once a number is set', async () => {
		const { session } = setup();
		await session.open();
		expect(session.printTag.visible).toBe(true);
		session.form.set('assetTag', '001-281', 'printed');
		expect(session.printTag.visible).toBe(false);
	});
});

describe('CardFormSession: a tag the session already has (G4)', () => {
	function open() {
		const other = makeCard('Saw', []);
		other.id = 'c2';
		other.form.fields.assetTag.value = '000-101';
		const record = {
			step: 'review',
			tiles: [
				{ id: 'open', kind: 'one', photoIds: [], analysed: false, number: '000-102' },
				{ id: 't', kind: 'one', photoIds: [], analysed: true },
			],
			cards: [makeCard('Stabilo', []), other],
			leftOut: [],
		};
		const shelf = {
			record,
			location: 'shelf',
			photoBlob: async () => null,
			addPhoto: async () => 'x',
			removePhotos: async () => {},
			update: (change: (r: typeof record) => void) => change(record),
		};
		return cardFormFor('c1', shelf as unknown as ShelfSession)!;
	}

	it.each([
		['000-101', 'Already on card 2'],
		['000-102', 'Already on tile 1'],
	])('refuses %s typed or scanned: %s', async (assetId, message) => {
		const session = open();
		await session.open();
		await session.assetTag.typed(assetId);
		expect(session.assetTag.notice).toEqual({ kind: 'refused', message });
		expect(session.form.field('assetTag').value).toBe('');
		session.assetTag.clearNotice();
		expect(await session.onCode(parseScannedCode(assetId))).toBe(false);
		expect(session.form.field('assetTag').value).toBe('');
		session.close();
	});

	it('says on leaving that a typed tag did not go on', async () => {
		const session = open();
		await session.open();
		// The blur of the tap on Done.
		void session.assetTag.typed('101');
		await session.finish();
		expect(mocks.toast).toHaveBeenCalledWith(
			'Tag not set on Stabilo: Already on card 2',
			'warning'
		);
		session.close();
	});

	it('names the holder of a held one', async () => {
		mocks.holdersOf.mockResolvedValue({
			holders: [{ id: 'd', name: 'Drill', isLocation: false }],
		});
		const session = open();
		await session.open();
		void session.assetTag.typed('005');
		await session.finish();
		expect(mocks.toast).toHaveBeenCalledWith(
			'Tag not set on Stabilo: 000-005 is already on Drill',
			'warning'
		);
		session.close();
	});
});
