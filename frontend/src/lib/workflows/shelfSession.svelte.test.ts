import { newTile } from '$lib/shelf/tiles';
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
});
