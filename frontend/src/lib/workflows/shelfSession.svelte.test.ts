import { leaveOut } from '$lib/shelf/leftOut';
import { addTile, newTile, setTileResult } from '$lib/shelf/tiles';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	newSessionRecord,
	type ShelfSessionRecord,
	type ShelfStore,
	type ShelfSummary,
} from '$lib/services/shelfSessionStore';
import { ShelfSession } from './shelfSession.svelte';

class MemoryStore implements ShelfStore {
	record: ShelfSessionRecord | null = null;
	photos = new Map<string, Blob>();
	saves = 0;
	async load() {
		return this.record;
	}
	async save(session: ShelfSessionRecord) {
		this.saves++;
		this.record = structuredClone(session);
		return true;
	}
	async clear() {
		this.record = null;
		this.photos.clear();
	}
	async summary(): Promise<ShelfSummary | null> {
		return null;
	}
	async putPhoto(id: string, blob: Blob) {
		this.photos.set(id, blob);
		return true;
	}
	async getPhoto(id: string) {
		return this.photos.get(id) ?? null;
	}
	async deletePhotos(ids: readonly string[]) {
		for (const id of ids) this.photos.delete(id);
	}
}

let store: MemoryStore;
let clock: number;
const make = () => new ShelfSession({ store, now: () => clock, debounceMs: 600 });

beforeEach(() => {
	vi.useFakeTimers();
	store = new MemoryStore();
	clock = 1000;
});
afterEach(() => vi.useRealTimers());

describe('ShelfSession', () => {
	it('has no session until one is started', async () => {
		const s = make();
		await s.load();
		expect(s.exists).toBe(false);
		expect(s.step).toBeNull();
	});

	it('restores a stored session, however old', async () => {
		store.record = newSessionRecord('loc-1', 'review', 1);
		const s = make();
		clock = 1000 * 24 * 3600 * 1000;
		await s.load();
		expect(s.exists).toBe(true);
		expect(s.step).toBe('review');
		expect(s.location).toBe('loc-1');
	});

	it('restores a session stored with the retired thumbnail box', async () => {
		const record = newSessionRecord('loc-1', 'review', 1);
		const card = { id: 'c1', tileId: 't', form: {}, photoIds: ['p1'], thumbBox: [0, 0, 0.5, 0.5] };
		store.record = { ...record, cards: [card as never] };
		const s = make();
		await s.load();
		expect(s.record?.cards[0].photoIds).toEqual(['p1']);
	});

	it('start saves at once', async () => {
		const s = make();
		await s.load();
		await s.start('loc-2', 'capture');
		expect(store.record).toMatchObject({ location: 'loc-2', step: 'capture' });
	});

	it('saves a change after the debounce, many changes as one write', async () => {
		const s = make();
		await s.load();
		await s.start('loc-1', 'capture');
		store.saves = 0;
		s.update((r) => r.tiles.push({ ...newTile('t1', 'x'), photoIds: [] }));
		s.update((r) => r.tiles.push({ ...newTile('t2', 'x'), photoIds: [] }));
		expect(store.saves).toBe(0);
		await vi.advanceTimersByTimeAsync(600);
		expect(store.saves).toBe(1);
		expect(store.record?.tiles).toHaveLength(2);
	});

	it('a step change saves at once', async () => {
		const s = make();
		await s.load();
		await s.start('loc-1', 'location');
		store.saves = 0;
		await s.goTo('capture');
		expect(store.saves).toBe(1);
		expect(store.record?.step).toBe('capture');
	});

	it('flush writes a pending change now', async () => {
		const s = make();
		await s.load();
		await s.start('loc-1', 'capture');
		s.update((r) => (r.marks.tile = 't1'));
		await s.flush();
		expect(store.record?.marks.tile).toBe('t1');
	});

	it('stores a photo as a blob outside the record and reads it back', async () => {
		const s = make();
		await s.load();
		await s.start('loc-1', 'capture');
		const id = await s.addPhoto(new Blob(['xyz'], { type: 'image/jpeg' }));
		expect(await s.photoBlob(id)).toBe(store.photos.get(id));
		expect(JSON.stringify(store.record)).not.toContain('xyz');
		await s.removePhotos([id]);
		expect(await s.photoBlob(id)).toBeNull();
	});

	it('setLocation keeps the work and stamps the time', async () => {
		const s = make();
		await s.load();
		await s.start('loc-1', 'capture');
		s.update((r) => r.tiles.push({ ...newTile('t1', 'x'), photoIds: [] }));
		clock = 5000;
		await s.setLocation('loc-9');
		expect(store.record).toMatchObject({ location: 'loc-9', updatedAt: 5000 });
		expect(store.record?.tiles).toHaveLength(1);
	});

	it('discard drops the session and the photos, and cancels a pending save', async () => {
		const s = make();
		await s.load();
		await s.start('loc-1', 'capture');
		const id = await s.addPhoto(new Blob(['a']));
		s.update((r) => r.tiles.push({ ...newTile('t1', 'x'), photoIds: [id] }));
		await s.discard();
		await vi.advanceTimersByTimeAsync(1000);
		expect(s.exists).toBe(false);
		expect(store.record).toBeNull();
		expect(store.photos.size).toBe(0);
	});

	it('hasWork is false for a bare location and true once there are tiles or cards', async () => {
		const s = make();
		await s.load();
		await s.start('loc-1', 'capture');
		expect(s.hasWork).toBe(false);
		s.update((r) => r.tiles.push({ ...newTile('t1', 'x'), photoIds: [] }));
		expect(s.hasWork).toBe(true);
	});

	it('left-out entries survive a reload', async () => {
		const s = make();
		await s.load();
		await s.start('loc', 'review');
		s.update((r) => {
			const tile = addTile(r, 'p1');
			setTileResult(r, tile.id, {
				cards: [
					{
						id: 'c1',
						tileId: tile.id,
						photoIds: ['p1'],
						form: { fields: { assetTag: { value: '', source: null, pills: [] } } },
					} as never,
				],
			});
			leaveOut(r, 'c1');
		});
		await s.flush();
		const again = make();
		await again.load();
		expect(again.record!.cards).toEqual([]);
		expect(again.record!.leftOut.map((e) => [e.id, e.reason])).toEqual([
			['c1', { kind: 'removed' }],
		]);
		expect(again.hasWork).toBe(true);
	});

	it('tells the person once when the session cannot be saved, and keeps the state in memory', async () => {
		const warnings: string[] = [];
		store.save = async () => false;
		const s = new ShelfSession({
			store,
			now: () => clock,
			debounceMs: 600,
			warn: (m) => warnings.push(m),
		});
		await s.load();
		await s.start('loc', 'capture');
		s.update((r) => void addTile(r, 'p1'));
		await s.flush();
		expect(warnings).toHaveLength(1);
		expect(s.record?.tiles).toHaveLength(1);
	});

	it('addPhoto fails (no dangling id) when the blob could not be stored', async () => {
		store.putPhoto = async () => false;
		const s = make();
		await s.load();
		await expect(s.addPhoto(new Blob(['x']))).rejects.toThrow();
	});

	it('a new shelf location moves the cards that were on the old shelf; cards moved elsewhere keep theirs', async () => {
		const paths: Record<string, string> = { old: 'Garage', next: 'Attic', other: 'Cellar' };
		const s = new ShelfSession({
			store,
			now: () => clock,
			debounceMs: 600,
			pathOf: (id) => paths[id],
		});
		await s.load();
		await s.start('old', 'review');
		const withLocation = (id: string, loc: string) =>
			({
				id,
				tileId: 't',
				photoIds: [],
				form: { fields: {}, location: { id: loc, path: paths[loc], source: null } },
			}) as never;
		s.update((r) => {
			r.cards.push(withLocation('a', 'old'), withLocation('b', 'other'));
			r.leftOut.push({
				id: 'c',
				card: withLocation('c', 'old'),
				slot: 0,
				reason: { kind: 'removed' },
			});
		});
		await s.setLocation('next');
		const where = (c: { form: { location: { id: string; path: string } | null } }) =>
			c.form.location?.id + ':' + c.form.location?.path;
		expect(s.record!.cards.map(where)).toEqual(['next:Attic', 'other:Cellar']);
		expect(where(s.record!.leftOut[0].card)).toBe('next:Attic');
		await s.setLocation('old');
		expect(s.record!.cards.map(where)).toEqual(['old:Garage', 'other:Cellar']);
	});
});
