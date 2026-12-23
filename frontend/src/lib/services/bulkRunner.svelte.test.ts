import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	undoState: vi.fn(),
	showToast: vi.fn(),
	restoreDismissals: vi.fn(),
}));
vi.mock('$lib/api/items', () => ({ items: { undoState: mocks.undoState } }));
vi.mock('$lib/api/cleanup', () => ({
	cleanup: { dismissals: { remove: mocks.restoreDismissals } },
}));
vi.mock('$lib/stores/ui.svelte', () => ({ showToast: mocks.showToast }));

import type { StateUndo } from '$lib/api/items';
import { dismissSpec, moveSpec, type BulkTarget } from './bulkActions';
import { BulkRunner } from './bulkRunner.svelte';
import type { BulkOutcome } from './bulkActions';
import { UndoStore } from './undoStore.svelte';

const spec = moveSpec({ id: 'garage', name: 'Garage' });
const target = (id: string): BulkTarget => ({ id, name: `Item ${id}`, photoId: null });
const snap = (id: string): StateUndo => ({
	before: { fields: {}, entity: { parentId: `before-${id}` } },
	after: { fields: {}, entity: { parentId: 'garage' } },
});
const done = (id: string): BulkOutcome => ({
	kind: 'done',
	highlight: false,
	label: 'moved',
	snapshot: snap(id),
	state: { status: 'home', loan: null },
	name: `Item ${id}`,
	photoId: null,
});
const noop: BulkOutcome = { kind: 'noop', label: 'already here', name: 'x', photoId: null };
const failed = (reason: string): BulkOutcome => ({ kind: 'failed', reason });

let store: UndoStore;
let outcomes: Record<string, BulkOutcome | (() => Promise<BulkOutcome>)>;
const refresh = vi.fn();

const make = (concurrency = 4) =>
	new BulkRunner({
		store,
		refresh,
		concurrency,
		perform: () => async (id) => {
			const o = outcomes[id] ?? done(id);
			return typeof o === 'function' ? o() : o;
		},
	});

beforeEach(async () => {
	globalThis.indexedDB = new IDBFactory();
	store = new UndoStore();
	await store.load();
	outcomes = {};
	refresh.mockReset();
	mocks.undoState.mockReset();
	mocks.undoState.mockResolvedValue({});
	mocks.showToast.mockReset();
});

describe('a run', () => {
	it('writes every item, counts done / skipped / failed, files done ones in the batch and refreshes once', async () => {
		outcomes = { b: noop, c: failed('Network down') };
		const runner = make();
		runner.propose(spec, ['a', 'b', 'c', 'd'].map(target));
		await runner.confirm();

		expect(runner.counts).toEqual({ done: 2, skipped: 1, failed: 1, notDone: 0 });
		expect(runner.problems).toEqual([
			{ id: 'c', name: 'Item c', kind: 'failed', reason: 'Network down' },
		]);
		expect(store.bulkBatch?.action).toBe('Move to Garage');
		expect(store.bulkBatch?.entries.map((e) => e.itemId).sort()).toEqual(['a', 'd']);
		expect(runner.open).toBe(true);
		expect(runner.running).toBe(false);
		expect(refresh).toHaveBeenCalledTimes(1);
	});

	it('nothing is written until confirmed', async () => {
		const perform = vi.fn(() => async () => done('a'));
		const runner = new BulkRunner({ store, refresh, perform });
		runner.propose(spec, [target('a')]);
		expect(perform).not.toHaveBeenCalled();
		expect(runner.pending?.targets).toHaveLength(1);
		runner.cancelPending();
		expect(runner.pending).toBeNull();
		expect(runner.run).toBeNull();
	});

	it('tells the screen which items stay selected: failed and not done, done and skipped leave', async () => {
		outcomes = { b: noop, c: failed('x') };
		const runner = make();
		const settled = vi.fn();
		runner.propose(spec, ['a', 'b', 'c'].map(target), settled);
		await runner.confirm();
		expect(settled).toHaveBeenCalledWith(['c']);
	});

	it('shows progress as finished of total while running', async () => {
		let release!: () => void;
		outcomes = { a: () => new Promise((r) => (release = () => r(done('a')))) };
		const runner = make(1);
		runner.propose(spec, ['a', 'b'].map(target));
		const finished = runner.confirm();
		await vi.waitFor(() => expect(runner.running).toBe(true));
		expect(runner.progress).toEqual({ finished: 0, total: 2 });
		release();
		await finished;
		expect(runner.progress).toEqual({ finished: 2, total: 2 });
	});

	it('a thrown write counts as failed with its message', async () => {
		outcomes = {
			a: async () => {
				throw new Error('boom');
			},
		};
		const runner = make();
		runner.propose(spec, [target('a')]);
		await runner.confirm();
		expect(runner.problems[0]).toMatchObject({ kind: 'failed', reason: 'boom' });
	});
});

describe('stop', () => {
	it('lets running writes finish and lists the rest as not done', async () => {
		let release!: () => void;
		outcomes = { a: () => new Promise((r) => (release = () => r(done('a')))) };
		const runner = make(1);
		const settled = vi.fn();
		runner.propose(spec, ['a', 'b', 'c'].map(target), settled);
		const finished = runner.confirm();
		await vi.waitFor(() => expect(runner.running).toBe(true));
		const stopped = runner.stop();
		release();
		await Promise.all([finished, stopped]);

		expect(runner.counts).toEqual({ done: 1, skipped: 0, failed: 0, notDone: 2 });
		expect(runner.problems.map((p) => [p.id, p.kind])).toEqual([
			['b', 'notDone'],
			['c', 'notDone'],
		]);
		expect(settled).toHaveBeenCalledWith(['b', 'c']);
	});
});

describe('retry failed', () => {
	it('runs the same action on just the failed and not done items and keeps one batch', async () => {
		outcomes = { b: failed('Network down') };
		const runner = make();
		runner.propose(spec, ['a', 'b'].map(target));
		await runner.confirm();
		expect(runner.canRetry).toBe(true);

		outcomes = {};
		const settled = vi.fn();
		runner.onsettled = settled;
		await runner.retry();

		expect(runner.counts).toEqual({ done: 2, skipped: 0, failed: 0, notDone: 0 });
		expect(store.bulkBatch?.entries.map((e) => e.itemId).sort()).toEqual(['a', 'b']);
		expect(settled).toHaveBeenCalledWith([]);
		expect(runner.canRetry).toBe(false);
	});
});

describe('undo', () => {
	it('writes every done item back, with progress, and a second run replaces the batch', async () => {
		outcomes = { c: noop };
		const runner = make();
		runner.propose(spec, ['a', 'b', 'c'].map(target));
		await runner.confirm();
		expect(runner.canUndo).toBe(true);

		await runner.undo();

		expect(mocks.undoState).toHaveBeenCalledTimes(2);
		expect(mocks.undoState.mock.calls.map((c) => c[0]).sort()).toEqual(['a', 'b']);
		expect(runner.counts).toEqual({ undone: 2, failed: 0 });
		expect(runner.progress).toEqual({ finished: 2, total: 2 });
		expect(runner.canUndo).toBe(false);
		expect(refresh).toHaveBeenCalledTimes(2);
	});

	it('lists items that could not be put back and Retry failed tries just those', async () => {
		const runner = make();
		runner.propose(spec, ['a', 'b'].map(target));
		await runner.confirm();
		mocks.undoState.mockImplementation(async (id: string) => {
			if (id === 'b') throw new Error('Network down');
			return {};
		});
		await runner.undo();
		expect(runner.counts).toEqual({ undone: 1, failed: 1 });
		expect(runner.problems).toEqual([
			expect.objectContaining({ name: 'Item b', kind: 'failed', reason: 'Network down' }),
		]);

		mocks.undoState.mockReset();
		mocks.undoState.mockResolvedValue({});
		await runner.retry();
		expect(mocks.undoState).toHaveBeenCalledTimes(1);
		expect(runner.counts).toEqual({ undone: 2, failed: 0 });
	});
});

describe('closing and coming back', () => {
	it('closing toasts "12 moved to Garage" with Undo that reopens the sheet and undoes', async () => {
		const runner = make();
		runner.propose(spec, ['a', 'b'].map(target));
		await runner.confirm();
		await runner.close();

		expect(runner.open).toBe(false);
		const [message, , , options] = mocks.showToast.mock.calls[0];
		expect(message).toBe('2 moved to Garage');
		options.action.run();
		await vi.waitFor(() => expect(mocks.undoState).toHaveBeenCalledTimes(2));
		expect(runner.open).toBe(true);
	});

	it('no toast when nothing was written', async () => {
		outcomes = { a: noop };
		const runner = make();
		runner.propose(spec, [target('a')]);
		await runner.confirm();
		await runner.close();
		expect(mocks.showToast).not.toHaveBeenCalled();
	});

	it('the result sheet comes back after a reload with its Undo working, until closed', async () => {
		outcomes = { b: failed('Network down') };
		const first = make();
		first.propose(spec, ['a', 'b'].map(target));
		await first.confirm();

		store = new UndoStore();
		const reloaded = make();
		await reloaded.restore();
		expect(reloaded.open).toBe(true);
		expect(reloaded.counts).toEqual({ done: 1, skipped: 0, failed: 1, notDone: 0 });
		expect(reloaded.canRetry).toBe(true);
		await reloaded.undo();
		expect(mocks.undoState).toHaveBeenCalledTimes(1);

		await reloaded.close();
		store = new UndoStore();
		const again = make();
		await again.restore();
		expect(again.open).toBe(false);
	});

	it('a run cut off by a reload comes back with the unfinished items as not done', async () => {
		let release!: () => void;
		outcomes = { a: () => new Promise((r) => (release = () => r(done('a')))) };
		const first = make(1);
		first.propose(spec, ['a', 'b', 'c'].map(target));
		void first.confirm();
		await vi.waitFor(() => expect(first.running).toBe(true));

		store = new UndoStore();
		const reloaded = make();
		await reloaded.restore();
		release();
		expect(reloaded.running).toBe(false);
		expect(reloaded.counts).toMatchObject({ notDone: 3 });
		expect(reloaded.problems[0].reason).toMatch(/interrupted/i);
	});
});

describe('moveNow (a Move with nothing unusual)', () => {
	it('writes without a confirm, leaves no result sheet and toasts the count with Undo', async () => {
		outcomes = { b: noop, c: noop };
		const runner = make();
		const settled = vi.fn();
		await runner.moveNow(spec, ['a', 'b', 'c'].map(target), settled);

		expect(runner.pending).toBeNull();
		expect(runner.open).toBe(false);
		expect(settled).toHaveBeenCalledWith([]);
		expect(mocks.showToast).toHaveBeenCalledWith(
			'1 moved to Garage · 2 already there',
			'success',
			10_000,
			expect.objectContaining({ action: expect.objectContaining({ label: 'Undo' }) })
		);
	});

	it('the toast Undo puts every moved item back', async () => {
		const runner = make();
		await runner.moveNow(spec, ['a', 'b', 'c'].map(target));
		expect(mocks.showToast.mock.calls[0][0]).toBe('3 moved to Garage');
		mocks.showToast.mock.calls[0][3].action.run();
		await vi.waitFor(() => expect(mocks.undoState).toHaveBeenCalledTimes(3));
	});

	const undoOf = (toast: number) => mocks.showToast.mock.calls[toast][3].action.run as () => void;
	const undone = () => mocks.undoState.mock.calls.map((c) => c[0]).sort();

	it('Undo opens no sheet when all went back: a toast says so', async () => {
		const runner = make();
		await runner.moveNow(spec, ['a', 'b'].map(target));
		undoOf(0)();
		await vi.waitFor(() => expect(mocks.showToast).toHaveBeenCalledTimes(2));
		expect(mocks.showToast).toHaveBeenLastCalledWith('Undone: 2 moved to Garage', 'success');
		expect(runner.open).toBe(false);
	});

	it('Undo opens the sheet when an item could not be put back, and Retry failed works', async () => {
		const runner = make();
		await runner.moveNow(spec, ['a', 'b'].map(target));
		mocks.undoState.mockRejectedValueOnce(new Error('Network down'));
		undoOf(0)();
		await vi.waitFor(() => expect(runner.open).toBe(true));
		expect(runner.counts).toEqual({ undone: 1, failed: 1 });
		expect(mocks.showToast).toHaveBeenCalledTimes(1);
		await runner.retry();
		expect(runner.counts).toEqual({ undone: 2, failed: 0 });
	});

	it('each Undo toast undoes its own move, whatever ran since', async () => {
		const runner = make();
		await runner.moveNow(spec, ['a', 'b'].map(target));
		await runner.moveNow(moveSpec({ id: 'attic', name: 'Attic' }), [target('c')]);
		undoOf(0)();
		await vi.waitFor(() => expect(mocks.showToast).toHaveBeenCalledTimes(3));
		expect(undone()).toEqual(['a', 'b']);
		expect(mocks.showToast.mock.calls[2][0]).toBe('Undone: 2 moved to Garage');
		expect(runner.run?.spec.name).toBe('Move to Attic');
		expect(runner.canUndo).toBe(true);
		undoOf(1)();
		await vi.waitFor(() => expect(undone()).toEqual(['a', 'b', 'c']));
	});

	it('Undo of an older move leaves an item moved again since where it is', async () => {
		const runner = make();
		await runner.moveNow(spec, ['a', 'b'].map(target));
		await runner.moveNow(moveSpec({ id: 'attic', name: 'Attic' }), [target('a')]);
		undoOf(0)();
		await vi.waitFor(() => expect(mocks.showToast).toHaveBeenCalledTimes(3));
		expect(undone()).toEqual(['b']);
		expect(mocks.showToast.mock.calls[2][0]).toBe(
			'Undone: 1 moved to Garage · 1 changed again since'
		);
	});

	it('Undo of an older move that fails says why and can be tried again', async () => {
		const runner = make();
		await runner.moveNow(spec, [target('a')]);
		await runner.moveNow(moveSpec({ id: 'attic', name: 'Attic' }), [target('c')]);
		mocks.undoState.mockRejectedValueOnce(new Error('Network down'));
		undoOf(0)();
		await vi.waitFor(() => expect(mocks.showToast).toHaveBeenCalledTimes(3));
		expect(mocks.showToast.mock.calls[2].slice(0, 2)).toEqual([
			"1 of 1 couldn't be put back: Network down",
			'error',
		]);
		undoOf(2)();
		await vi.waitFor(() => expect(mocks.undoState).toHaveBeenCalledTimes(2));
	});

	it('Undo tapped while another action runs waits for it', async () => {
		const runner = make();
		await runner.moveNow(spec, [target('a')]);
		let release!: () => void;
		outcomes = { c: () => new Promise((r) => (release = () => r(done('c')))) };
		const second = runner.moveNow(moveSpec({ id: 'attic', name: 'Attic' }), [target('c')]);
		await vi.waitFor(() => expect(release).toBeDefined());
		undoOf(0)();
		release();
		await second;
		await vi.waitFor(() => expect(undone()).toEqual(['a']));
	});

	it('keeps the result sheet open when something failed, and Retry failed works', async () => {
		outcomes = { b: failed('Network down') };
		const runner = make();
		await runner.moveNow(spec, ['a', 'b'].map(target));
		expect(runner.open).toBe(true);
		expect(mocks.showToast).not.toHaveBeenCalled();

		outcomes = {};
		await runner.retry();
		expect(runner.counts).toEqual({ done: 2, skipped: 0, failed: 0, notDone: 0 });
	});

	it('says so when the writes all turned out to be already done', async () => {
		outcomes = { a: noop };
		const runner = make();
		await runner.moveNow(spec, [target('a')]);
		expect(runner.open).toBe(false);
		expect(mocks.showToast).toHaveBeenCalledWith('Already in Garage', 'info');
	});
});

describe('a Delete run', () => {
	it('counts deleted items as done, keeps no Undo entries and offers no Undo', async () => {
		outcomes = { a: { kind: 'deleted' }, b: { kind: 'deleted' }, c: failed('Network down') };
		const runner = make();
		runner.propose(spec, [target('a'), target('b'), target('c')]);

		await runner.confirm();

		expect(runner.counts).toEqual({ done: 2, skipped: 0, failed: 1, notDone: 0 });
		expect(store.bulkBatch?.entries ?? []).toHaveLength(0);
		expect(runner.canUndo).toBe(false);
		expect(runner.canRetry).toBe(true);
	});
});

describe('a Dismiss run', () => {
	const dismissSpecNotTagged = dismissSpec('not_tagged', "Won't tag this");

	it('dismisses every item in one call, files one batch entry and Undo restores all in one call', async () => {
		const add = vi.fn(async () => ({ count: 3 }));
		mocks.restoreDismissals.mockResolvedValue({ count: 0 });
		const one = vi.fn();
		const runner = new BulkRunner({ store, refresh, perform: () => one, dismiss: add });
		runner.propose(dismissSpecNotTagged, ['a', 'b', 'c'].map(target));
		await runner.confirm();

		const list = ['a', 'b', 'c'].map((id) => ({ kind: 'not_tagged', subject: [id] }));
		expect(add).toHaveBeenCalledTimes(1);
		expect(add).toHaveBeenCalledWith(list);
		expect(one).not.toHaveBeenCalled();
		expect(runner.counts).toEqual({ done: 3, skipped: 0, failed: 0, notDone: 0 });
		expect(store.bulkBatch?.entries).toHaveLength(1);
		expect(runner.canUndo).toBe(true);

		await runner.undo();
		expect(mocks.restoreDismissals).toHaveBeenCalledTimes(1);
		expect(mocks.restoreDismissals).toHaveBeenCalledWith(list);
		expect(runner.counts).toEqual({ undone: 3, failed: 0 });
	});

	it('a refused call fails every row and Retry failed dismisses them', async () => {
		const add = vi.fn().mockRejectedValueOnce(new Error('Server said no')).mockResolvedValue({});
		const runner = new BulkRunner({ store, refresh, dismiss: add });
		runner.propose(dismissSpecNotTagged, ['a', 'b'].map(target));
		await runner.confirm();
		expect(runner.counts).toMatchObject({ done: 0, failed: 2 });
		expect(runner.problems[0].reason).toContain('Server said no');

		await runner.retry();
		expect(runner.counts).toMatchObject({ done: 2, failed: 0 });
		expect(add).toHaveBeenCalledTimes(2);
	});
});
