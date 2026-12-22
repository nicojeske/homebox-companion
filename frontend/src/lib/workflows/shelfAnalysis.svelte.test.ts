import { describe, expect, it, vi } from 'vitest';
import { newSessionRecord, type ShelfSessionRecord } from '$lib/services/shelfSessionStore';
import { addPhotoToTile, addTile, setTileKind, setTileResult } from '$lib/shelf/tiles';
import type { DetectionResponse } from '$lib/types';
import { ShelfAnalysis, type ShelfAnalysisDeps } from './shelfAnalysis.svelte';

vi.mock('$lib/api/index', () => ({ vision: {}, fieldPreferences: {} }));
vi.mock('$lib/api/barcode', () => ({ barcode: {} }));
vi.mock('$lib/stores/tags.svelte', () => ({ tagStore: {} }));
vi.mock('$lib/stores/locations.svelte', () => ({ locationStore: {} }));
vi.mock('./shelfSession.svelte', () => ({ shelfSession: {} }));

const answer = (...names: string[]): DetectionResponse =>
	({ items: names.map((name) => ({ name })), message: '', compressed_images: [] }) as never;

function setup(over: Partial<ShelfAnalysisDeps> = {}) {
	const record: ShelfSessionRecord = newSessionRecord('loc', 'capture', 0);
	const deps: ShelfAnalysisDeps = {
		record: () => record,
		update: (change) => change(record),
		photo: async () => new Blob(['x'], { type: 'image/jpeg' }),
		detect: vi.fn(async () => answer('Thing')),
		lookup: vi.fn(async () => null),
		knownTags: async () => [],
		defaultTagId: async () => null,
		pathOf: () => 'Garage › Shelf 2',
		...over,
	};
	return { record, deps, analysis: new ShelfAnalysis(deps) };
}

describe('ShelfAnalysis', () => {
	it('four tiles: a card each for three one-thing tiles (all photos, tags carried) and a card per shelf item, in tile order', async () => {
		const { record, deps, analysis } = setup();
		const t1 = addTile(record, 'a1');
		addPhotoToTile(record, t1.id, 'a2');
		t1.number = '001-281';
		addTile(record, 'b1');
		addTile(record, 'c1');
		const t4 = addTile(record, 'd1');
		setTileKind(record, t4.id, 'several');
		vi.mocked(deps.detect).mockImplementation(async (files, o) =>
			o.singleItem ? answer(`one-${files.length}`) : answer('x', 'y', 'z')
		);

		const summary = await analysis.run();

		expect(summary).toEqual({ read: 4, failed: 0, empty: 0, cancelled: false });
		expect(record.cards.map((c) => c.form.fields.name.value)).toEqual([
			'one-2',
			'one-1',
			'one-1',
			'x',
			'y',
			'z',
		]);
		expect(record.cards[0].photoIds).toEqual(['a1', 'a2']);
		expect(record.cards[0].form.fields.assetTag.value).toBe('001-281');
		expect(record.cards.slice(3).every((c) => c.photoIds.join() === 'd1')).toBe(true);
		expect(record.tiles.every((t) => t.analysed)).toBe(true);
		const calls = vi.mocked(deps.detect).mock.calls;
		expect(calls.find(([f]) => f.length === 2)?.[1]).toMatchObject({
			singleItem: true,
			quickAdd: true,
		});
		expect(calls.find(([, o]) => !o.singleItem)?.[1]).toMatchObject({
			singleItem: false,
			quickAdd: false,
			compressedCopies: false,
		});
	});

	it('a stored barcode is looked up and its data goes along as context', async () => {
		const { record, deps, analysis } = setup({
			lookup: vi.fn(async (code) => ({
				code,
				status: 'hit' as const,
				product: { title: 'Edding 3000', brand: 'Edding', image_url: null, category: null },
				cached: true,
				looked_up_at: null,
			})),
		});
		addTile(record, 'a1').barcode = '4006381333931';
		addTile(record, 'b1');
		await analysis.run();
		expect(deps.lookup).toHaveBeenCalledTimes(1);
		const sent = vi.mocked(deps.detect).mock.calls.map(([, o]) => o.extraInstructions);
		expect(sent.filter(Boolean)).toHaveLength(1);
		expect(sent.find(Boolean)).toContain('Title: Edding 3000; Brand: Edding');
	});

	it('a failing lookup does not fail the tile', async () => {
		const { record, analysis } = setup({ lookup: async () => Promise.reject(new Error('x')) });
		addTile(record, 'a1').barcode = '4006381333931';
		expect((await analysis.run()).read).toBe(1);
	});

	it('a failing tile is marked failed, the rest still read; Retry reads only that tile', async () => {
		const { record, deps, analysis } = setup();
		const a = addTile(record, 'a1');
		addTile(record, 'b1');
		vi.mocked(deps.detect).mockRejectedValueOnce(new Error('provider error'));

		const summary = await analysis.run();
		expect(summary).toMatchObject({ read: 1, failed: 1 });
		expect(record.tiles[0]).toMatchObject({ analysed: false, outcome: 'failed' });
		expect(record.cards).toHaveLength(1);

		vi.mocked(deps.detect).mockClear();
		expect(await analysis.retry(a.id)).toBe('cards');
		expect(deps.detect).toHaveBeenCalledTimes(1);
		expect(record.cards.map((c) => c.tileId)).toEqual([a.id, record.tiles[1].id]);
		expect(record.tiles[0].outcome).toBeUndefined();
	});

	it('a tile that found nothing is analysed with outcome empty and no card', async () => {
		const { record, analysis } = setup({ detect: async () => answer() });
		addTile(record, 'a1');
		expect(await analysis.run()).toMatchObject({ read: 0, empty: 1 });
		expect(record.tiles[0]).toMatchObject({ analysed: true, outcome: 'empty' });
		expect(record.cards).toEqual([]);
	});

	it('a missing photo fails the tile', async () => {
		const { record, analysis } = setup({ photo: async () => null });
		addTile(record, 'a1');
		expect((await analysis.run()).failed).toBe(1);
	});

	it('runs at most `concurrency` calls at once and reports progress', async () => {
		let open = 0;
		let peak = 0;
		const { record, analysis } = setup({
			concurrency: 2,
			detect: async () => {
				open++;
				peak = Math.max(peak, open);
				await new Promise((r) => setTimeout(r, 5));
				open--;
				return answer('t');
			},
		});
		for (let i = 0; i < 5; i++) addTile(record, `p${i}`);
		const run = analysis.run();
		expect(analysis.running).toBe(true);
		await run;
		expect(peak).toBe(2);
		expect(analysis.done).toBe(5);
		expect(analysis.total).toBe(5);
		expect(analysis.running).toBe(false);
	});

	it('reads only tiles not yet read', async () => {
		const { record, deps, analysis } = setup();
		addTile(record, 'a1');
		await analysis.run();
		addTile(record, 'b1');
		vi.mocked(deps.detect).mockClear();
		await analysis.run();
		expect(deps.detect).toHaveBeenCalledTimes(1);
		expect(record.cards).toHaveLength(2);
	});

	it('cancel drops the calls in flight and leaves their tiles unread', async () => {
		let release: () => void = () => {};
		const { record, analysis } = setup({
			detect: (_f, o) =>
				new Promise((_res, rej) => {
					release = () => rej(new DOMException('x', 'AbortError'));
					o.signal?.addEventListener('abort', release);
				}),
		});
		addTile(record, 'a1');
		const run = analysis.run();
		await new Promise((r) => setTimeout(r, 0));
		analysis.cancel();
		const summary = await run;
		expect(summary.cancelled).toBe(true);
		expect(record.tiles[0]).toMatchObject({ analysed: false });
		expect(record.tiles[0].outcome).toBeUndefined();
	});

	it('Retry reads a tile that found nothing, and one never read', async () => {
		const { record, deps, analysis } = setup();
		const empty = addTile(record, 'a1');
		setTileResult(record, empty.id, { cards: [] });
		const unread = addTile(record, 'b1');
		expect(await analysis.retry(empty.id)).toBe('cards');
		expect(await analysis.retry(unread.id)).toBe('cards');
		expect(record.cards.map((c) => c.tileId)).toEqual([empty.id, unread.id]);
		// Both have their cards: nothing to read again.
		expect(await analysis.retry(empty.id)).toBe('gone');
		expect(deps.detect).toHaveBeenCalledTimes(2);
	});

	it('a failed tile keeps the reason in plain words', async () => {
		const reasonOf = async (over: Partial<ShelfAnalysisDeps>) => {
			const { record, analysis } = setup(over);
			addTile(record, 'a1');
			await analysis.run();
			return record.tiles[0].reason;
		};
		const failing = (error: Error) => ({ detect: async () => Promise.reject(error) });
		const network = (isTimeout: boolean) =>
			failing(Object.assign(new Error('x'), { name: 'NetworkError', isTimeout }));
		expect(await reasonOf(network(false))).toBe('No connection');
		expect(await reasonOf(network(true))).toBe('The AI took too long');
		expect(await reasonOf(failing(new Error('An unexpected error occurred')))).toBe(
			'The AI is unavailable'
		);
		expect(await reasonOf({ photo: async () => null })).toBe('A photo is missing on this device');
	});

	it('Retry all reads every failed tile and only those, with progress', async () => {
		const { record, deps, analysis } = setup();
		const ids = ['a', 'b', 'c', 'd'].map((p) => addTile(record, p).id);
		setTileResult(record, ids[0], { failed: true });
		setTileResult(record, ids[1], { failed: true });
		setTileResult(record, ids[2], { cards: [] });
		const run = analysis.retryFailed();
		expect(analysis.running).toBe(true);
		expect(analysis.total).toBe(2);
		expect(analysis.reading).toEqual([ids[0], ids[1]]);
		// Already in the run: a second Retry, or adding it by hand, does nothing.
		expect(await analysis.retry(ids[0])).toBe('gone');
		expect(await analysis.addByHand(ids[1])).toBe(false);
		expect(await run).toMatchObject({ read: 2, failed: 0 });
		expect(analysis.done).toBe(2);
		expect(analysis.reading).toEqual([]);
		expect(deps.detect).toHaveBeenCalledTimes(2);
		expect(record.cards.map((c) => c.tileId)).toEqual([ids[0], ids[1]]);
	});

	it('Add by hand gives a card without a name, with photos, tag, barcode and the default Tag', async () => {
		const { record, deps, analysis } = setup({
			knownTags: async () => [{ id: 'd', name: 'Companion' }],
			defaultTagId: async () => 'd',
		});
		const t = addTile(record, 'a1');
		addPhotoToTile(record, t.id, 'a2');
		t.number = '001-281';
		t.barcode = '4006381333931';
		setTileResult(record, t.id, { failed: true, reason: 'No connection' });
		expect(await analysis.addByHand(t.id)).toBe(true);
		expect(deps.detect).not.toHaveBeenCalled();
		const [card] = record.cards;
		expect(card).toMatchObject({ tileId: t.id, photoIds: ['a1', 'a2'] });
		expect(card.form.fields).toMatchObject({
			name: { value: '' },
			assetTag: { value: '001-281' },
			barcode: { value: '4006381333931' },
		});
		expect(card.form.tags.map((x) => x.id)).toEqual(['d']);
		expect(card.form.location?.id).toBe('loc');
		expect(record.tiles[0]).toMatchObject({ analysed: true });
		expect(record.tiles[0].outcome).toBeUndefined();
		expect(record.tiles[0].reason).toBeUndefined();
	});

	it('a photo and a tag the tile got while it was being read go on its card', async () => {
		const { record, analysis } = setup({
			detect: async () => {
				addPhotoToTile(record, record.tiles[0].id, 'a2');
				record.tiles[0].number = '001-281';
				return answer('Thing');
			},
		});
		addTile(record, 'a1');
		await analysis.run();
		expect(record.cards[0].photoIds).toEqual(['a1', 'a2']);
		expect(record.cards[0].form.fields.assetTag.value).toBe('001-281');
	});

	it('a tile removed while it is read counts as nothing', async () => {
		const { record, analysis } = setup({
			detect: async () => {
				record.tiles = [];
				return answer('Thing');
			},
		});
		addTile(record, 'a1');
		expect(await analysis.run()).toEqual({ read: 0, failed: 0, empty: 0, cancelled: false });
		expect(record.cards).toEqual([]);
	});
});
