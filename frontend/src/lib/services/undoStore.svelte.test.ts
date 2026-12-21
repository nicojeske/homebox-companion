import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { openDB } from 'idb';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ undoState: vi.fn(), restoreDismissals: vi.fn() }));
vi.mock('$lib/api/items', () => ({ items: { undoState: mocks.undoState } }));
vi.mock('$lib/api/cleanup', () => ({
	cleanup: { dismissals: { remove: mocks.restoreDismissals } },
}));

import { ApiError } from '$lib/api/client';
import type { StateUndo } from '$lib/api/items';
import { UndoStore } from './undoStore.svelte';

const DAY = 24 * 60 * 60 * 1000;
const T0 = Date.UTC(2026, 0, 10, 12);

const snapshot = (name: string): StateUndo => ({
	before: { fields: { 'Lent to': null }, entity: { parentId: `before-${name}` } },
	after: { fields: {}, entity: { parentId: `after-${name}` } },
});
const input = (itemId: string, label = 'moved') => ({
	itemId,
	name: `Item ${itemId}`,
	photoId: `photo-${itemId}`,
	label,
	snapshot: snapshot(itemId),
});

let clock = T0;
const open = async () => {
	const store = new UndoStore({ now: () => clock });
	await store.load();
	return store;
};

beforeEach(() => {
	globalThis.indexedDB = new IDBFactory();
	clock = T0;
	mocks.undoState.mockReset();
	mocks.restoreDismissals.mockReset();
});

describe('move log', () => {
	it('adds entries newest first with the fields the log shows', async () => {
		const store = await open();
		await store.add('move', input('a', 'back and moved'));
		clock += 1000;
		await store.add('move', input('b'));

		expect(store.moveLog.map((e) => e.itemId)).toEqual(['b', 'a']);
		expect(store.moveLog[1]).toMatchObject({
			itemId: 'a',
			name: 'Item a',
			photoId: 'photo-a',
			label: 'back and moved',
			snapshot: snapshot('a'),
			at: T0,
			undone: false,
		});
	});

	it('undo writes the snapshot back without the changed-since check and marks the entry undone', async () => {
		mocks.undoState.mockResolvedValue({ message: 'Undone' });
		const store = await open();
		const entry = await store.add('move', input('a'));

		const result = await store.undo(entry.id);

		expect(result).toEqual({ ok: true });
		expect(mocks.undoState).toHaveBeenCalledWith('a', snapshot('a'), { force: true });
		expect(store.moveLog[0].undone).toBe(true);
	});

	it('a failed undo leaves the entry as it was and says why', async () => {
		mocks.undoState.mockRejectedValue(new ApiError(404, 'Item not found'));
		const store = await open();
		const entry = await store.add('move', input('a'));

		expect(await store.undo(entry.id)).toEqual({ ok: false, reason: 'Item not found' });
		expect(store.moveLog[0].undone).toBe(false);
	});

	it('undoing an entry twice calls the service once', async () => {
		mocks.undoState.mockResolvedValue({ message: 'Undone' });
		const store = await open();
		const entry = await store.add('move', input('a'));

		await store.undo(entry.id);
		await store.undo(entry.id);

		expect(mocks.undoState).toHaveBeenCalledTimes(1);
	});

	it('drops entries older than 7 days when the store opens, keeps the rest', async () => {
		const first = await open();
		await first.add('move', input('old'));
		clock += 6 * DAY;
		await first.add('move', input('recent'));
		clock += DAY + 1; // 'old' is now 7 days and 1 ms old

		const reopened = await open();

		expect(reopened.moveLog.map((e) => e.itemId)).toEqual(['recent']);
	});

	it('survives a reload', async () => {
		mocks.undoState.mockResolvedValue({ message: 'Undone' });
		const first = await open();
		const a = await first.add('move', input('a'));
		await first.add('move', input('b'));
		await first.undo(a.id);

		const reloaded = await open();

		expect(reloaded.moveLog.map((e) => [e.itemId, e.undone])).toEqual([
			['b', false],
			['a', true],
		]);
	});
});

describe('last bulk batch', () => {
	it('is replaced by the next batch and never expires by age', async () => {
		const store = await open();
		await store.startBulkBatch('Move to Garage');
		await store.add('bulk', input('a'));
		await store.add('bulk', input('b'));
		expect(store.bulkBatch?.entries.map((e) => e.itemId)).toEqual(['a', 'b']);

		clock += 30 * DAY;
		await store.startBulkBatch('Lend to Ben');
		await store.add('bulk', input('c'));
		const reloaded = await open();

		expect(reloaded.bulkBatch?.action).toBe('Lend to Ben');
		expect(reloaded.bulkBatch?.entries.map((e) => e.itemId)).toEqual(['c']);
	});

	it('undoes a batch entry like a log entry', async () => {
		mocks.undoState.mockResolvedValue({ message: 'Undone' });
		const store = await open();
		await store.startBulkBatch('Move to Garage');
		const entry = await store.add('bulk', input('a'));

		expect(await store.undo(entry.id)).toEqual({ ok: true });
		expect(store.bulkBatch?.entries[0].undone).toBe(true);
	});

	it('does not touch the move log', async () => {
		const store = await open();
		await store.add('move', input('a'));
		await store.startBulkBatch('Move');
		expect(store.moveLog).toHaveLength(1);
	});
});

describe('destination', () => {
	const garage = { kind: 'location', id: 'loc-1', name: 'Garage' } as const;

	it('is restored when set within the last hour', async () => {
		const first = await open();
		await first.setDestination(garage);
		clock += 60 * 60 * 1000;

		expect((await open()).destination).toEqual(garage);
	});

	it('is not restored after an hour', async () => {
		const first = await open();
		await first.setDestination(garage);
		clock += 60 * 60 * 1000 + 1;

		expect((await open()).destination).toBeNull();
	});

	it('can be cleared', async () => {
		const first = await open();
		await first.setDestination(garage);
		await first.setDestination(null);

		expect((await open()).destination).toBeNull();
	});
});

describe('persistence', () => {
	it('stores the log, the last batch and the destination only: never items waiting for one', async () => {
		const store = await open();
		await store.add('move', input('a'));
		await store.startBulkBatch('Move');
		await store.setDestination({ kind: 'location', id: 'l', name: 'L' });

		const db = await openDB('hbc-move');
		const keys = await db.getAllKeys(db.objectStoreNames[0]);
		const saved = await db.get(db.objectStoreNames[0], keys[0]);
		db.close();

		expect(keys).toHaveLength(1);
		expect(Object.keys(saved).sort()).toEqual(['bulkBatch', 'destination', 'moveLog']);
	});

	it('deletes the old hbc-relocate database on first open', async () => {
		const old = await openDB('hbc-relocate', 1, {
			upgrade: (db) => void db.createObjectStore('session'),
		});
		await old.put('session', { entries: [{ itemId: 'x' }] }, 'current');
		old.close();

		await open();

		const names = (await indexedDB.databases()).map((d) => d.name);
		expect(names).not.toContain('hbc-relocate');
		expect(names).toContain('hbc-move');
	});
});

describe('a dismissal entry', () => {
	const dismissals = [
		{ kind: 'not_tagged', subject: ['a'] },
		{ kind: 'not_tagged', subject: ['b'] },
	];

	it('undo restores every dismissal in one call and not through the item state service', async () => {
		mocks.restoreDismissals.mockResolvedValue({ count: 0 });
		const store = await open();
		await store.startBulkBatch("Dismiss · Won't tag this");
		const entry = await store.add('bulk', {
			itemId: 'a',
			name: '2 items',
			photoId: null,
			label: 'dismissed',
			dismissals,
		});

		expect(await store.undo(entry.id)).toEqual({ ok: true });
		expect(mocks.restoreDismissals).toHaveBeenCalledTimes(1);
		expect(mocks.restoreDismissals).toHaveBeenCalledWith(dismissals);
		expect(mocks.undoState).not.toHaveBeenCalled();
		expect(store.bulkBatch?.entries[0].undone).toBe(true);
	});

	it('a refused restore leaves the entry as it was', async () => {
		mocks.restoreDismissals.mockRejectedValue(new Error('offline'));
		const store = await open();
		const entry = await store.add('bulk', {
			itemId: 'a',
			name: '2 items',
			photoId: null,
			label: 'dismissed',
			dismissals,
		});
		expect((await store.undo(entry.id)).ok).toBe(false);
		expect(store.bulkBatch?.entries[0].undone).toBe(false);
	});

	it('is still undoable after a reload', async () => {
		mocks.restoreDismissals.mockResolvedValue({ count: 0 });
		const first = await open();
		await first.add('bulk', {
			itemId: 'a',
			name: '2 items',
			photoId: null,
			label: 'dismissed',
			dismissals,
		});
		const second = await open();
		const entry = second.bulkBatch!.entries[0];
		expect(await second.undo(entry.id)).toEqual({ ok: true });
		expect(mocks.restoreDismissals).toHaveBeenCalledWith(dismissals);
	});
});
