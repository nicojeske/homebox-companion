import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it } from 'vitest';
import { newTile } from '$lib/shelf/tiles';
import { IdbShelfStore, newSessionRecord } from './shelfSessionStore';

const tile = (id: string, photoIds: string[]) => ({ ...newTile(id, photoIds[0] ?? 'x'), photoIds });

let store: IdbShelfStore;
beforeEach(() => {
	globalThis.indexedDB = new IDBFactory();
	store = new IdbShelfStore();
});

describe('IdbShelfStore', () => {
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
		rec.cards.push({ id: 'c1' });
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
