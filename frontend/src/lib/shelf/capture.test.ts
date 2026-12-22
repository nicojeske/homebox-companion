import { describe, expect, it, vi } from 'vitest';
import { ShelfSession } from '$lib/workflows/shelfSession.svelte';
import type { ShelfSessionRecord, ShelfStore } from '$lib/services/shelfSessionStore';
import { addFiles, removeTilePhoto } from './capture';

let saved: ShelfSessionRecord | null = null;
function memoryStore(): ShelfStore & { photos: Map<string, Blob> } {
	const photos = new Map<string, Blob>();
	return {
		photos,
		load: async () => saved,
		save: async (r) => ((saved = structuredClone(r)), true),
		clear: async () => photos.clear(),
		summary: async () => null,
		putPhoto: async (id, b) => (photos.set(id, b), true),
		getPhoto: async (id) => photos.get(id) ?? null,
		deletePhotos: async (ids) => ids.forEach((i) => photos.delete(i)),
	};
}
const file = (n: string, size = 1) => new File([new Uint8Array(size)], n);
const limits = { maxImages: 3, maxFileSizeMb: 1 };

async function setup() {
	saved = null;
	const store = memoryStore();
	const session = new ShelfSession({ store, debounceMs: 0 });
	await session.start('loc', 'capture');
	return { store, session };
}

describe('addFiles', () => {
	it('each file starts its own tile when no tile is named', async () => {
		const { session, store } = await setup();
		const notes: string[] = [];
		await addFiles(session, [file('a'), file('b')], { limits, notify: (m) => notes.push(m) });
		expect(session.record!.tiles).toHaveLength(2);
		expect(store.photos.size).toBe(2);
		expect(notes).toEqual([]);
	});

	it('files go onto the named tile', async () => {
		const { session } = await setup();
		await addFiles(session, [file('a')], { limits, notify: vi.fn() });
		const id = session.record!.tiles[0].id;
		await addFiles(session, [file('b')], { limits, tileId: id, notify: vi.fn() });
		expect(session.record!.tiles[0].photoIds).toHaveLength(2);
	});

	it('stops at the photo limit and says so once; skips big files', async () => {
		const { session, store } = await setup();
		const notes: string[] = [];
		await addFiles(
			session,
			[file('a'), file('big', 2 * 1024 * 1024), file('b'), file('c'), file('d')],
			{
				limits,
				notify: (m) => notes.push(m),
			}
		);
		expect(session.record!.tiles).toHaveLength(3);
		expect(store.photos.size).toBe(3);
		expect(notes).toEqual(['File big is too large (max 1 MB)', 'Maximum 3 images allowed']);
	});

	it('drops the stored blob when a photo is removed', async () => {
		const { session, store } = await setup();
		await addFiles(session, [file('a')], { limits, notify: vi.fn() });
		const t = session.record!.tiles[0];
		await removeTilePhoto(session, t.id, t.photoIds[0]);
		expect(session.record!.tiles).toEqual([]);
		expect(store.photos.size).toBe(0);
	});

	it('a reload restores tiles and their photos', async () => {
		const { session, store } = await setup();
		await addFiles(session, [file('a'), file('b')], { limits, notify: vi.fn() });
		await session.flush();
		const again = new ShelfSession({ store, debounceMs: 0 });
		await again.load();
		expect(again.record!.tiles).toHaveLength(2);
		expect(await again.photoBlob(again.record!.tiles[0].photoIds[0])).not.toBeNull();
	});
});
