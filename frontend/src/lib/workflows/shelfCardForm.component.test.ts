import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushSync } from 'svelte';

const mocks = vi.hoisted(() => ({
	detect: vi.fn(),
	fetchTags: vi.fn(),
	toast: vi.fn(),
}));
vi.mock('$lib/api/vision', () => ({ vision: { detect: mocks.detect } }));
vi.mock('$lib/stores/ui.svelte', () => ({ showToast: mocks.toast }));
vi.mock('$lib/stores/tags.svelte', () => ({
	tagStore: { tags: [{ id: 't1', name: 'Pens' }], fetchTags: mocks.fetchTags },
}));
vi.mock('$lib/stores/locations.svelte', () => ({ locationStore: { pathOf: () => 'Garage' } }));

import type { ShelfCardRecord } from '$lib/services/shelfSessionStore';
import { QuickAddForm } from './quickAddForm.svelte';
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
	const commits: { form?: unknown; photoIds?: string[] }[] = [];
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
		...over,
	};
	const session = new CardFormSession(deps);
	return { session, commits, removed };
}

beforeEach(() => {
	mocks.detect.mockReset().mockResolvedValue({
		items: [{ name: 'Other', quantity: 1, tag_ids: [], suggested_tags: ['Pens', 'Stationery'] }],
		message: '',
		compressed_images: [],
	});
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

describe('CardFormSession: Print tag', () => {
	it('is there while the card has no number and gone once a number is set', async () => {
		const { session } = setup();
		await session.open();
		expect(session.printTag.visible).toBe(true);
		session.form.set('assetTag', '001-281', 'printed');
		expect(session.printTag.visible).toBe(false);
	});
});
