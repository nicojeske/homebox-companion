import { describe, expect, it, vi } from 'vitest';
import type { QuickAddRequest } from '$lib/api/items';
import {
	newSessionRecord,
	type ShelfCardRecord,
	type ShelfSessionRecord,
} from '$lib/services/shelfSessionStore';
import { buildCards } from '$lib/shelf/cards.svelte';
import { addTile, newTile } from '$lib/shelf/tiles';
import { ShelfSubmit, type CardWriter, type SubmitDeps } from './shelfSubmit.svelte';

const recent = vi.hoisted(() => ({ recordRecentTags: vi.fn() }));
vi.mock('$lib/utils/recentTags', () => recent);

function card(
	id: string,
	name: string,
	photoIds: string[] = [],
	over: Partial<ShelfCardRecord> = {}
) {
	const [c] = buildCards([{ name } as never], {
		tile: { ...newTile(`t-${id}`, photoIds[0] ?? 'x'), photoIds },
		location: { id: 'shelf', path: 'Garage › Shelf 2' },
		lookup: null,
		knownTags: [],
		defaultTag: null,
	});
	return { ...c, id, ...over };
}

function setup(cards: ShelfCardRecord[]) {
	const record: ShelfSessionRecord = {
		...newSessionRecord('shelf', 'review', 0),
		cards,
	};
	const calls: string[] = [];
	const bodies: QuickAddRequest[] = [];
	const uploads: { item: string; file: string; primary: boolean }[] = [];
	const failing = { create: new Set<string>(), photo: new Set<string>() };
	const deps: SubmitDeps = {
		session: {
			record,
			update: (fn) => fn(record),
			photoBlob: async (id) => new Blob([id], { type: 'image/jpeg' }),
		},
		quickAdd: async (body) => {
			calls.push(`create ${body.name}`);
			bodies.push(body);
			if (failing.create.has(body.name)) throw new Error('No connection');
			return { item: { id: `i-${body.name}`, name: body.name, assetId: null }, movedFrom: null };
		},
		upload: async (item, file, { primary }) => {
			const photo = (await file.text()).trim();
			calls.push(`upload ${item} ${photo}`);
			if (failing.photo.has(photo)) throw new Error('boom');
			uploads.push({ item, file: photo, primary });
		},
		refresh: vi.fn(),
		rememberLocation: vi.fn(),
		pathOf: () => 'Garage › Shelf 2',
	};
	return { submit: new ShelfSubmit(deps), record, deps, calls, bodies, uploads, failing };
}

describe('Submit all runner', () => {
	it('creates the cards in list order, photos primary first, then refreshes once', async () => {
		const t = setup([card('a', 'Hinge', ['p1', 'p2']), card('b', 'Saw', ['p3'])]);

		expect(await t.submit.run()).toBe('done');

		expect(t.calls).toEqual([
			'create Hinge',
			'upload i-Hinge p1',
			'upload i-Hinge p2',
			'create Saw',
			'upload i-Saw p3',
		]);
		expect(t.uploads.map((u) => u.primary)).toEqual([true, false, true]);
		expect(t.deps.refresh).toHaveBeenCalledTimes(1);
		expect(t.deps.rememberLocation).toHaveBeenCalledWith('shelf');
	});

	it('counts the Tags of each saved card as recent, not those of a failed one', async () => {
		recent.recordRecentTags.mockClear();
		const tagged = (id: string, name: string, tag: string) => {
			const c = card(id, name);
			c.form.tags = [{ id: tag, name: tag }];
			return c;
		};
		const t = setup([tagged('a', 'One', 't1'), tagged('b', 'Two', 't2')]);
		t.failing.create.add('Two');

		await t.submit.run();

		expect(recent.recordRecentTags.mock.calls).toEqual([[[{ id: 't1', name: 't1' }]]]);
	});

	it('sends Move tag here, the tag number and the AI custom fields in the create call', async () => {
		const c = card('a', 'Pen', ['p1'], { customFields: { Colour: 'red' } });
		c.form.fields.assetTag.value = '001-281';
		c.form.moveFrom = { id: 'holder', name: 'Old', isLocation: false };
		const t = setup([c]);

		await t.submit.run();

		expect(t.bodies[0]).toMatchObject({
			name: 'Pen',
			locationId: 'shelf',
			assetId: '001-281',
			moveTagFrom: 'holder',
			customFields: { Colour: 'red' },
		});
	});

	it('a failed card stays with its reason, the run carries on, Retry failed adds only it', async () => {
		const t = setup([card('a', 'One'), card('b', 'Two'), card('c', 'Three')]);
		t.failing.create.add('Two');

		expect(await t.submit.run()).toBe('stopped');

		expect(t.calls).toEqual(['create One', 'create Two', 'create Three']);
		expect(t.record.cards[1].submit).toEqual({ error: 'No connection' });
		expect(t.record.cards[0].submit?.item?.id).toBe('i-One');

		t.failing.create.clear();
		t.calls.length = 0;
		expect(await t.submit.run()).toBe('done');
		expect(t.calls).toEqual(['create Two']);
	});

	it('failed photos keep the item and Retry uploads only those', async () => {
		const t = setup([card('a', 'Hinge', ['p1', 'p2', 'p3'])]);
		t.failing.photo.add('p2');

		expect(await t.submit.run()).toBe('stopped');

		expect(t.record.cards[0].submit).toMatchObject({
			item: { id: 'i-Hinge' },
			photosLeft: ['p2'],
			photoTotal: 3,
		});

		t.failing.photo.clear();
		t.calls.length = 0;
		expect(await t.submit.retryPhotos('a')).toBe('done');
		expect(t.calls).toEqual(['upload i-Hinge p2']);
		expect(t.uploads.at(-1)?.primary).toBe(false);
		expect(t.record.cards[0].submit?.photosLeft).toEqual([]);
		expect(t.calls).not.toContain('create Hinge');
	});

	it('a failed primary photo claims primary again on Retry', async () => {
		const t = setup([card('a', 'Hinge', ['p1', 'p2'])]);
		t.failing.photo.add('p1');
		await t.submit.run();

		t.failing.photo.clear();
		await t.submit.retryPhotos('a');

		expect(t.uploads.find((u) => u.file === 'p1')?.primary).toBe(true);
	});

	it('never creates a card again once its item exists', async () => {
		const t = setup([card('a', 'Hinge', ['p1'])]);
		t.failing.photo.add('p1');
		await t.submit.run();
		t.calls.length = 0;

		await t.submit.run();

		expect(t.calls).toEqual([]);
	});

	it('an aborted run stops: the card it was on and the ones after it stay unmarked', async () => {
		const t = setup([card('a', 'One'), card('b', 'Two'), card('c', 'Three')]);
		const controller = new AbortController();
		const quickAdd = t.deps.quickAdd;
		const submit = new ShelfSubmit({
			...t.deps,
			quickAdd: async (body, signal) => {
				if (body.name === 'Two') {
					controller.abort();
					throw new DOMException('aborted', 'AbortError');
				}
				return quickAdd(body, signal);
			},
		});

		await expect(submit.run(controller.signal)).resolves.toBe('stopped');

		expect(t.calls).toEqual(['create One']);
		expect(t.record.cards.map((c) => c.submit?.item?.name ?? c.submit?.error ?? null)).toEqual([
			'One',
			null,
			null,
		]);
	});

	it('writes the tagged cards before the untagged ones', async () => {
		const scanned = card('b', 'Saw');
		scanned.form.fields.assetTag.value = '000-102';
		const t = setup([card('a', 'Hinge'), scanned]);

		expect(await t.submit.run()).toBe('done');

		expect(t.calls).toEqual(['create Saw', 'create Hinge']);
		expect(t.submit.finish()?.added.map((i) => [i.name, i.tagged])).toEqual([
			['Hinge', false],
			['Saw', true],
		]);
	});

	it('reports progress while it runs', async () => {
		const t = setup([card('a', 'One'), card('b', 'Two')]);
		const seen: (string | null)[] = [];
		const quickAdd = t.deps.quickAdd;
		const submit = new ShelfSubmit({
			...t.deps,
			quickAdd: async (body, signal) => {
				seen.push(`${submit.progress?.current}/${submit.progress?.total}`);
				return quickAdd(body, signal);
			},
		});

		await submit.run();

		expect(seen).toEqual(['1/2', '2/2']);
		expect(submit.progress).toBeNull();
	});

	it('uses the writer a card is given (the seam for "already have it" cards)', async () => {
		const update: CardWriter = {
			claimPrimary: false,
			write: async () => ({ id: 'existing', name: 'Old saw', assetId: null, updated: true }),
		};
		const t = setup([card('a', 'Saw', ['p1']), card('b', 'Pen')]);
		const submit = new ShelfSubmit({
			...t.deps,
			writerFor: (c) => (c.id === 'a' ? update : undefined!),
		});

		await submit.run();

		expect(t.uploads[0]).toEqual({ item: 'existing', file: 'p1', primary: false });
		expect(submit.finish()).toMatchObject({
			updated: [{ id: 'existing', name: 'Old saw' }],
			added: [{ id: 'i-Pen', name: 'Pen' }],
		});
	});

	it('finish counts the added items and those carrying a tag number', async () => {
		const tagged = card('a', 'Hinge');
		tagged.form.fields.assetTag.value = '001-281';
		const t = setup([tagged, card('b', 'Saw')]);
		await t.submit.run();

		expect(t.submit.finish()).toEqual({
			location: { id: 'shelf', path: 'Garage › Shelf 2' },
			added: [
				{ id: 'i-Hinge', name: 'Hinge', tagged: true },
				{ id: 'i-Saw', name: 'Saw', tagged: false },
			],
			updated: [],
			tagged: 1,
		});
	});

	it('a tile without items keeps a run from being done, also after a photo retry', async () => {
		const { submit, record, failing } = setup([card('a', 'Saw', ['p1'])]);
		addTile(record, 'p9');
		failing.photo.add('p1');
		expect(await submit.run()).toBe('stopped');
		failing.photo.clear();
		expect(await submit.retryPhotos('a')).toBe('stopped');
		record.tiles = [];
		expect(await submit.run()).toBe('done');
	});
});

describe('a card whose form is open', () => {
	it('is written last, once its form is left, with the edits made in it', async () => {
		const t = setup([card('a', 'Hinge'), card('b', 'Saw'), card('c', 'Drill')]);
		const release = t.submit.keepOpen('a');
		const run = t.submit.run();
		await vi.waitFor(() => expect(t.calls).toEqual(['create Saw', 'create Drill']));
		expect(t.submit.busy('a')).toBe(false);
		t.record.cards[0].form.fields.name.value = 'Long hinge';
		release();
		expect(await run).toBe('done');
		expect(t.calls[2]).toBe('create Long hinge');
	});

	it('left out or without a name after its form: no item is made', async () => {
		const t = setup([card('a', 'Hinge'), card('b', 'Saw')]);
		const releases = [t.submit.keepOpen('a'), t.submit.keepOpen('b')];
		const run = t.submit.run();
		t.record.cards[1].form.fields.name.value = '';
		t.record.cards.splice(0, 1);
		releases.forEach((release) => release());
		expect(await run).toBe('stopped');
		expect(t.calls).toEqual([]);
	});

	it('busy names the card being written', async () => {
		const t = setup([card('a', 'Hinge')]);
		let busy = false;
		const submit = new ShelfSubmit({
			...t.deps,
			quickAdd: async () => {
				busy = submit.busy('a');
				throw new Error('No connection');
			},
		});
		await submit.run();
		expect(busy).toBe(true);
		expect(submit.busy('a')).toBe(false);
	});
});
