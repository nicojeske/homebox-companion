import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushSync } from 'svelte';

const mocks = vi.hoisted(() => ({
	detect: vi.fn(),
	correct: vi.fn(),
	fetchTags: vi.fn(),
	toast: vi.fn(),
}));
vi.mock('$lib/api/vision', () => ({
	vision: { detect: mocks.detect, correct: mocks.correct },
}));
vi.mock('$lib/stores/ui.svelte', () => ({ showToast: mocks.toast }));
vi.mock('$lib/stores/tags.svelte', () => ({
	tagStore: { tags: [{ id: 't1', name: 'Pens' }], fetchTags: mocks.fetchTags },
}));
vi.mock('$lib/stores/locations.svelte', () => ({ locationStore: { pathOf: () => 'Garage' } }));

import type { ShelfCardRecord } from '$lib/services/shelfSessionStore';
import { QuickAddForm, type FormSnapshot } from './quickAddForm.svelte';
import { CardFormSession, type CardFormDeps } from './shelfCardForm.svelte';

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

	it('runs the AI on removing a photo and drops only photos the card owns', async () => {
		const { session, commits, removed } = setup({}, makeCard('Stabilo', ['a', 'new9']));
		await session.open();
		const stop = session.watch();
		session.photos.remove(session.photos.items[1].id);
		flushSync();
		await tick();
		await tick();
		expect(commits.findLast((c) => c.photoIds)?.photoIds).toEqual(['a']);
		expect(removed).toEqual([['new9']]);
		expect(mocks.detect).toHaveBeenCalledTimes(1);
		session.photos.remove(session.photos.items[0].id);
		flushSync();
		await tick();
		expect(removed).toEqual([['new9']]);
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
	it('will not finish without a name', async () => {
		const { session, commits } = setup({}, makeCard(''));
		await session.open();
		expect(session.blocker).toBe('Name needed');
		expect(await session.finish()).toBe(false);
		expect(commits).toEqual([]);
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
		expect(await session.finish()).toBe(true);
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
		expect(await session.finish()).toBe(true);
		expect(commits.some((c) => c.form)).toBe(true);
		expect(commits.findLast((c) => c.photoIds)?.photoIds).toEqual(['a', 'b', 'new0']);
		stop();
	});
});

const transform = {
	scale: 1.5,
	rotation: 0,
	offsetX: 3,
	offsetY: 4,
	sourceImageIndex: 0,
	dataUrl: 'data:x',
};

describe('CardFormSession: Crop', () => {
	const several = (extra: Partial<CardFormDeps> = {}) =>
		setup(
			{ kind: 'several', shelfPhotoId: 'shelf', ...extra },
			makeCard('Hinge', ['shelf', 'close'])
		);

	it('is offered on a several-things card only', async () => {
		expect(setup().session.canCrop).toBe(false);
		expect(several().session.canCrop).toBe(true);
	});

	it('puts the crop where the shelf photo was as the primary, and keeps the tile photo', async () => {
		const { session, commits, removed } = several({
			photos: {
				load: async () => blob(),
				add: async () => 'crop1',
				remove: async (ids) => void removed.push(ids),
				owns: (id) => id !== 'shelf',
			},
		});
		await session.open();
		const stop = session.watch();
		session.applyCrop(file('crop.jpg'), transform);
		flushSync();
		await tick();
		await tick();
		expect(commits.findLast((c) => c.photoIds)?.photoIds).toEqual(['crop1', 'close']);
		expect(commits.findLast((c) => c.crop)?.crop).toEqual({
			originalId: 'shelf',
			photoId: 'crop1',
			transform: { scale: 1.5, rotation: 0, offsetX: 3, offsetY: 4, sourceImageIndex: 0 },
		});
		expect(session.cropped).toBe(true);
		expect(removed).toEqual([]);
		stop();
	});

	it('Use whole photo puts the shelf photo back and drops only the crop', async () => {
		const removed: string[][] = [];
		const card = makeCard('Hinge', ['crop1', 'close']);
		card.crop = {
			originalId: 'shelf',
			photoId: 'crop1',
			transform: { scale: 1, rotation: 0, offsetX: 0, offsetY: 0, sourceImageIndex: 0 },
		};
		const { session, commits } = setup(
			{
				kind: 'several',
				shelfPhotoId: 'shelf',
				photos: {
					load: async () => blob(),
					add: async () => 'new0',
					remove: async (ids) => void removed.push(ids),
					owns: (id) => id === 'crop1',
				},
			},
			card
		);
		await session.open();
		const stop = session.watch();
		expect(session.cropped).toBe(true);
		await session.useWholePhoto();
		flushSync();
		await tick();
		await tick();
		expect(commits.findLast((c) => c.photoIds)?.photoIds).toEqual(['shelf', 'close']);
		expect(commits.some((c) => c.crop === null)).toBe(true);
		expect(removed).toEqual([['crop1']]);
		expect(session.cropped).toBe(false);
		stop();
	});

	it('Crop & rotate on the crop keeps it a crop: Use whole photo still puts the shelf photo back', async () => {
		const removed: string[][] = [];
		const card = makeCard('Hinge', ['crop1', 'close']);
		card.crop = {
			originalId: 'shelf',
			photoId: 'crop1',
			transform: { scale: 1, rotation: 0, offsetX: 0, offsetY: 0, sourceImageIndex: 0 },
		};
		const { session, commits } = setup(
			{
				kind: 'several',
				shelfPhotoId: 'shelf',
				photos: {
					load: async () => blob(),
					add: async () => 'edited1',
					remove: async (ids) => void removed.push(ids),
					owns: (id) => id !== 'shelf' && id !== 'close',
				},
			},
			card
		);
		await session.open();
		const stop = session.watch();
		// What PhotosField does when the Crop & rotate editor saves.
		session.photos.replace(session.photos.items[0].id, file('crop-edited.jpg'));
		flushSync();
		await tick();
		await tick();
		expect(commits.findLast((c) => c.photoIds)?.photoIds).toEqual(['edited1', 'close']);
		expect(commits.some((c) => c.crop === null)).toBe(false);
		expect(commits.findLast((c) => c.crop)?.crop).toMatchObject({
			originalId: 'shelf',
			photoId: 'edited1',
		});
		expect(session.cropped).toBe(true);
		await session.useWholePhoto();
		flushSync();
		await tick();
		await tick();
		expect(commits.findLast((c) => c.photoIds)?.photoIds).toEqual(['shelf', 'close']);
		expect(session.cropped).toBe(false);
		expect(removed.flat()).toEqual(['crop1', 'edited1']);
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
		expect(await session.finish()).toBe(true);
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
