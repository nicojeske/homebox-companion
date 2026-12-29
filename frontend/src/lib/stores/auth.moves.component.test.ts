/** What an expired session, a sign-out and another sign-in do to the Move data (#213 review). */
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const groups = vi.hoisted(() => ({ list: vi.fn() }));
vi.mock('$lib/api', () => ({ groups, auth: {}, getConfig: vi.fn() }));
vi.mock('$lib/services/tokenRefresh', () => ({
	scheduleRefresh: vi.fn(),
	stopRefreshTimer: vi.fn(),
}));
// The other stores a logout clears are not what is under test.
vi.mock('./locations.svelte.ts', () => ({ locationStore: { clear: vi.fn() } }));
vi.mock('./tags.svelte.ts', () => ({ clearTagsCache: vi.fn() }));
vi.mock('../workflows/shelfSession.svelte.ts', () => ({ shelfSession: { discard: vi.fn() } }));
vi.mock('../components/items/thumbnails.svelte.ts', () => ({ resetThumbnails: vi.fn() }));

const later = () => new Date(Date.now() + 3_600_000);

/** A fresh app: empty browser storage, the modules loaded anew. */
async function app() {
	vi.resetModules();
	const { authStore } = await import('./auth.svelte');
	const { collectionStore } = await import('./collection.svelte');
	const { undoStore } = await import('$lib/services/undoStore.svelte');
	const { moveVisit } = await import('$lib/workflows/moveVisit.svelte');
	const task = { reset: vi.fn() };
	const signIn = (email: string) => authStore.setAuthenticatedState('t', later(), email);
	const filed = () =>
		undoStore.add('move', { itemId: 'i1', name: 'Drill', photoId: null, label: 'moved' });
	/** The logout's and sign-in's cleanup runs behind the call. */
	const settle = () => new Promise((resolve) => setTimeout(resolve, 20));
	return { authStore, collectionStore, undoStore, moveVisit, task, signIn, filed, settle };
}

describe('the Move data across sessions', () => {
	beforeEach(() => {
		globalThis.indexedDB = new IDBFactory();
		localStorage.clear();
		groups.list.mockReset().mockResolvedValue([{ id: 'g1' }, { id: 'g2' }]);
	});

	it('survives an expired session, with the collection, for the same user', async () => {
		const a = await app();
		a.signIn('jo@example.com');
		await a.collectionStore.fetchGroups();
		a.collectionStore.selectGroup('g2');
		await a.filed();

		a.authStore.logout({ expired: true });
		await a.settle();
		a.signIn('Jo@example.com');
		await a.collectionStore.fetchGroups();
		await a.settle();

		expect(a.undoStore.moveLog).toHaveLength(1);
		expect(a.collectionStore.selectedId).toBe('g2');
	});

	it('is cleared on a deliberate sign-out', async () => {
		const a = await app();
		a.signIn('jo@example.com');
		await a.filed();
		a.authStore.logout();
		await a.settle();
		expect(a.undoStore.moveLog).toEqual([]);
	});

	it('is cleared when somebody else signs in after an expired session', async () => {
		const a = await app();
		a.signIn('jo@example.com');
		await a.settle();
		await a.filed();
		a.authStore.logout({ expired: true });
		await a.settle();
		a.signIn('sam@example.com');
		await a.settle();
		expect(a.undoStore.moveLog).toEqual([]);
	});

	it('empties a running visit when somebody else signs in without a logout', async () => {
		const a = await app();
		a.signIn('jo@example.com');
		await a.filed();
		a.moveVisit.hold(a.task as never);
		a.signIn('sam@example.com');
		await a.settle();
		expect(a.task.reset).toHaveBeenCalled();
		expect(a.undoStore.moveLog).toEqual([]);
	});

	it('keeps a running visit when the same user signs in again', async () => {
		const a = await app();
		a.signIn('jo@example.com');
		await a.filed();
		a.moveVisit.hold(a.task as never);
		a.signIn('jo@example.com');
		await a.settle();
		expect(a.task.reset).not.toHaveBeenCalled();
		expect(a.undoStore.moveLog).toHaveLength(1);
	});

	it('gives data stored without an owner to the signed-in user, not to the next one', async () => {
		localStorage.setItem('hbc_user_email', 'jo@example.com');
		const a = await app();
		await a.filed();
		a.authStore.logout({ expired: true });
		await a.settle();
		a.signIn('sam@example.com');
		await a.settle();
		expect(a.undoStore.moveLog).toEqual([]);
	});

	it('is cleared when the collection it belongs to is gone', async () => {
		const a = await app();
		a.signIn('jo@example.com');
		await a.collectionStore.fetchGroups();
		a.collectionStore.selectGroup('g2');
		await a.filed();
		groups.list.mockResolvedValue([{ id: 'g1' }]);
		await a.collectionStore.fetchGroups();
		await a.settle();
		expect(a.undoStore.moveLog).toEqual([]);
	});
});
