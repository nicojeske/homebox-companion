import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildCards } from '$lib/shelf/cards.svelte';
import { newTile, setTileResult } from '$lib/shelf/tiles';
import { IdbShelfStore, newSessionRecord } from './shelfSessionStore';

const tile = (id: string, photoIds: string[]) => ({ ...newTile(id, photoIds[0] ?? 'x'), photoIds });

let store: IdbShelfStore;
beforeEach(() => {
	globalThis.indexedDB = new IDBFactory();
	store = new IdbShelfStore();
});

describe('IdbShelfStore', () => {
	it('drops the retired scan flow recovery database on first use', async () => {
		const old = indexedDB.open('hbc-scan-recovery', 1);
		await new Promise((done) => (old.onsuccess = () => (old.result.close(), done(null))));
		await store.load();
		await vi.waitFor(async () => {
			const names = (await indexedDB.databases()).map((d) => d.name);
			expect(names).not.toContain('hbc-scan-recovery');
		});
	});

	it('has no session at first', async () => {
		expect(await store.load()).toBeNull();
		expect(await store.summary()).toBeNull();
	});

	it('round-trips the record', async () => {
		const rec = newSessionRecord('loc-1', 'capture', 5);
		rec.tiles.push(tile('t1', ['p1']));
		expect(await store.save(rec)).toBe(true);
		expect(await store.load()).toEqual(rec);
	});

	it('round-trips cards and a failed tile (Review restores after a reload)', async () => {
		const rec = newSessionRecord('loc-1', 'review', 5);
		const t1 = tile('t1', ['p1', 'p2']);
		rec.tiles.push(t1, tile('t2', ['p3']));
		const cards = buildCards([{ name: 'Hinge', suggested_tags: ['Brass'] } as never], {
			tile: t1,
			location: { id: 'loc-1', path: 'Garage' },
			lookup: null,
			knownTags: [],
			defaultTag: null,
		});
		setTileResult(rec, 't1', { cards });
		setTileResult(rec, 't2', { failed: true, reason: 'No connection' });
		await store.save(rec);
		const back = await store.load();
		expect(back).toEqual(rec);
		expect(back?.cards[0].form.fields.name.value).toBe('Hinge');
		expect(back?.cards[0].form.tagOffers).toEqual(['Brass']);
		expect(back?.tiles[1]).toMatchObject({ outcome: 'failed', reason: 'No connection' });
	});

	it('keeps photos in their own store, apart from the record', async () => {
		await store.putPhoto('p1', new Blob(['abc'], { type: 'image/jpeg' }));
		const rec = newSessionRecord('loc-1', 'capture', 5);
		await store.save(rec);
		expect(JSON.stringify(await store.load())).not.toContain('abc');
		const back = await store.getPhoto('p1');
		expect(back?.size).toBe(3);
		expect(back?.type).toBe('image/jpeg');
		expect(await store.getPhoto('missing')).toBeNull();
	});

	it('writes a summary with the counts and the first photo', async () => {
		await store.putPhoto('p1', new Blob(['abcd']));
		const rec = newSessionRecord('loc-1', 'review', 9);
		rec.tiles.push(tile('t1', ['p1']), tile('t2', []));
		rec.cards.push({ id: 'c1', tileId: 't1', photoIds: ['p1'], form: {} as never });
		await store.save(rec);
		const summary = await store.summary();
		expect(summary).toMatchObject({
			step: 'review',
			location: 'loc-1',
			tiles: 2,
			cards: 1,
			updatedAt: 9,
		});
		expect(summary?.photo?.size).toBe(4);
	});

	it('deletes chosen photos', async () => {
		await store.putPhoto('p1', new Blob(['a']));
		await store.putPhoto('p2', new Blob(['b']));
		await store.deletePhotos(['p1']);
		expect(await store.getPhoto('p1')).toBeNull();
		expect(await store.getPhoto('p2')).not.toBeNull();
	});

	it('clear drops the session, the summary and every photo', async () => {
		await store.putPhoto('p1', new Blob(['a']));
		await store.save(newSessionRecord('loc-1', 'capture', 1));
		await store.clear();
		expect(await store.load()).toBeNull();
		expect(await store.summary()).toBeNull();
		expect(await store.getPhoto('p1')).toBeNull();
	});
});
