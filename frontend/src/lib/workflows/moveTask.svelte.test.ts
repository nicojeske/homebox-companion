import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { StateUndo } from '$lib/api/items';
import type { WriteOutcome } from '$lib/services/destinationWriter';
import { UndoStore } from '$lib/services/undoStore.svelte';
import type { MoveCode } from '$lib/scan/moveCode';
import { MoveTask } from './moveTask.svelte';

const mocks = vi.hoisted(() => ({ undoState: vi.fn() }));
vi.mock('$lib/api/items', () => ({ items: { undoState: mocks.undoState } }));

const snapshot: StateUndo = {
	before: { fields: {}, entity: { parentId: 'old' } },
	after: { fields: {}, entity: { parentId: 'new' } },
};

const locations: Record<string, { name: string; path: string[] }> = {
	garage: { name: 'Garage', path: ['Home'] },
	attic: { name: 'Attic', path: [] },
};

let codes: Record<string, MoveCode>;
let outcomes: WriteOutcome[];
const fileUnder = vi.fn();
const classify = vi.fn();
const toast = vi.fn();
const refresh = vi.fn();

const code = (raw: string) => ({ kind: 'entity' as const, entityId: raw, raw });
const done = (label = 'moved', name = 'Drill'): WriteOutcome => ({
	kind: 'done',
	highlight: false,
	label,
	snapshot,
	state: { status: 'home' } as never,
	name,
	photoId: 'ph',
});

let clock = 1_000_000;
function makeTask(store = new UndoStore({ now: () => clock })) {
	return {
		store,
		task: new MoveTask({
			store,
			classify,
			fileUnder,
			describeLocation: async (id) => {
				const found = locations[id];
				if (!found) throw new Error('no such location');
				return found;
			},
			toast,
			refresh,
			now: () => clock,
		}),
	};
}

beforeEach(() => {
	globalThis.indexedDB = new IDBFactory();
	codes = {
		garage: { kind: 'location', locationId: 'garage' },
		attic: { kind: 'location', locationId: 'attic' },
		drill: { kind: 'item', itemId: 'i1', name: 'Drill', photoId: 'ph' },
	};
	outcomes = [];
	classify.mockReset().mockImplementation(async (c: { raw: string }) => codes[c.raw]);
	fileUnder.mockReset().mockImplementation(async () => outcomes.shift() ?? done());
	toast.mockReset();
	refresh.mockReset();
	mocks.undoState.mockReset().mockResolvedValue({});
});

describe('Destination', () => {
	it('starts with none, and a location scan always switches it with a toast', async () => {
		const { task } = makeTask();
		await task.start();
		expect(task.destination).toBeNull();

		expect(await task.handleCode(code('garage'))).toBe(true);
		expect(task.destination).toMatchObject({ id: 'garage', name: 'Garage' });
		expect(task.destinationPath).toBe('Home › Garage');
		expect(toast).toHaveBeenCalledWith('Destination: Garage', 'success');

		await task.handleCode(code('attic'));
		expect(task.destination).toMatchObject({ id: 'attic' });
		expect(task.destinationPath).toBe('Attic');
	});

	it('comes back after a reload only within an hour', async () => {
		const first = makeTask();
		await first.task.start();
		await first.task.handleCode(code('garage'));

		clock += 59 * 60 * 1000;
		const soon = makeTask();
		await soon.task.start();
		expect(soon.task.destinationPath).toBe('Home › Garage');

		clock += 2 * 60 * 1000;
		const late = makeTask();
		await late.task.start();
		expect(late.task.destination).toBeNull();
	});

	it('holds items scanned with no Destination as waiting, writing nothing', async () => {
		codes.saw = { kind: 'item', itemId: 'i2', name: 'Saw', photoId: null };
		const { task } = makeTask();
		await task.start();
		expect(await task.handleCode(code('drill'))).toBe(true);
		expect(await task.handleCode(code('saw'))).toBe(true);
		expect(task.waitingRows.map((r) => r.name)).toEqual(['Saw', 'Drill']);
		expect(task.waitingCount).toBe(2);
		expect(task.visitRows).toEqual([]);
		expect(fileUnder).not.toHaveBeenCalled();
	});

	it('does not list the same waiting item twice', async () => {
		const { task } = makeTask();
		await task.start();
		await task.handleCode(code('drill'));
		expect(await task.handleCode(code('drill'))).toBe(true);
		expect(task.waitingCount).toBe(1);
	});

	it('files every waiting item in scan order when the first Destination is set', async () => {
		codes.saw = { kind: 'item', itemId: 'i2', name: 'Saw', photoId: null };
		codes.axe = { kind: 'item', itemId: 'i3', name: 'Axe', photoId: null };
		const { task } = makeTask();
		await task.start();
		for (const c of ['drill', 'saw', 'axe']) await task.handleCode(code(c));
		await task.handleCode(code('garage'));
		await task.whenIdle();
		expect(fileUnder.mock.calls.map((c) => c[0])).toEqual(['i1', 'i2', 'i3']);
		expect(fileUnder.mock.calls.every((c) => c[1].id === 'garage')).toBe(true);
		expect(task.waitingCount).toBe(0);
		expect(task.visitRows.map((r) => [r.name, r.status])).toEqual([
			['Drill', 'done'],
			['Drill', 'done'],
			['Drill', 'done'],
		]);
		expect(task.destinationPath).toBe('Home › Garage');
	});

	it.each([
		{ kind: 'lend', borrower: 'Jonas' },
		{ kind: 'gone', reason: 'Sold' },
	] as const)(
		'a %o first Destination takes the waiting items, persisted with Undo',
		async (dest) => {
			const { task, store } = makeTask();
			await task.start();
			await task.handleCode(code('drill'));
			await task.setDestination(dest);
			await task.whenIdle();
			expect(fileUnder).toHaveBeenCalledWith('i1', dest);
			expect(task.waitingCount).toBe(0);
			expect(task.visitRows[0]).toMatchObject({ status: 'done', canUndo: true });
			expect(store.moveLog).toHaveLength(1);
		}
	);

	it('picking a Destination in the picker takes the waiting items too', async () => {
		const { task } = makeTask();
		await task.start();
		await task.handleCode(code('drill'));
		await task.setLocation('attic');
		await task.whenIdle();
		expect(fileUnder).toHaveBeenCalledTimes(1);
		expect(task.waitingCount).toBe(0);
	});

	it('forgets waiting items on a new visit (they are never stored)', async () => {
		const { task, store } = makeTask();
		await task.start();
		await task.handleCode(code('drill'));
		const next = makeTask(store).task;
		await next.start();
		expect(next.waitingCount).toBe(0);
	});

	it('passes a code the task cannot use back to the router', async () => {
		codes.spare = { notForTask: "That's a spare asset tag (001-312): not used while moving" };
		const { task } = makeTask();
		await task.start();
		expect(await task.handleCode(code('spare'))).toEqual({
			notForTask: "That's a spare asset tag (001-312): not used while moving",
		});
	});
});

describe('Lend to and Gone Destinations', () => {
	it('Lend to becomes the Destination, shown as its divider text, and survives a reload', async () => {
		const first = makeTask();
		await first.task.start();
		await first.task.setDestination({ kind: 'lend', borrower: 'Jonas', dueBack: '2026-12-01' });
		expect(first.task.destinationText).toEqual({
			title: 'Lend to Jonas',
			detail: 'since today · due back 1 Dec · items keep their place',
		});

		const later = makeTask(first.store);
		await later.task.start();
		expect(later.task.destination).toMatchObject({ kind: 'lend', borrower: 'Jonas' });
	});

	it('files a scanned item under it and names the Borrower in the row', async () => {
		const { task } = makeTask();
		await task.start();
		await task.setDestination({ kind: 'lend', borrower: 'Jonas' });
		outcomes = [done('lent')];
		expect(await task.handleCode(code('drill'))).toBe(true);
		await task.whenIdle();
		expect(fileUnder).toHaveBeenCalledWith('i1', { kind: 'lend', borrower: 'Jonas' });
		expect(task.visitRows[0]).toMatchObject({ destination: 'Jonas', label: 'lent', canUndo: true });
	});

	it('a no-op row (already lent) has no Undo', async () => {
		const { task } = makeTask();
		await task.start();
		await task.setDestination({ kind: 'lend', borrower: 'Jonas' });
		outcomes = [{ kind: 'noop', label: 'already lent to Jonas', name: 'Drill', photoId: null }];
		await task.handleCode(code('drill'));
		await task.whenIdle();
		expect(task.visitRows[0]).toMatchObject({
			status: 'noop',
			label: 'already lent to Jonas',
			canUndo: false,
		});
	});

	it('changing the Destination never touches items already filed', async () => {
		const { task } = makeTask();
		await task.start();
		await task.setDestination({ kind: 'gone', reason: 'Sold' });
		await task.handleCode(code('drill'));
		await task.whenIdle();
		await task.setDestination({ kind: 'lend', borrower: 'Ben' });
		expect(fileUnder).toHaveBeenCalledTimes(1);
		expect(task.visitRows[0].destination).toBe('Gone');
		expect(task.destinationText).toEqual({
			title: 'Lend to Ben',
			detail: 'since today · items keep their place',
		});
	});

	it('Gone reads "Gone · Sold" dated today', async () => {
		const { task } = makeTask();
		await task.start();
		await task.setDestination({ kind: 'gone', reason: 'Sold' });
		expect(task.destinationText).toEqual({ title: 'Gone · Sold', detail: 'dated today' });
	});
});

describe('filing items', () => {
	async function ready() {
		const made = makeTask();
		await made.task.start();
		await made.task.handleCode(code('garage'));
		return made;
	}

	it('files a queued row that becomes a done row held in the undo store', async () => {
		const { task, store } = await ready();
		let finish!: (o: WriteOutcome) => void;
		fileUnder.mockImplementationOnce(() => new Promise((r) => (finish = r)));

		expect(await task.handleCode(code('drill'))).toBe(true);
		expect(task.visitRows).toMatchObject([
			{ name: 'Drill', status: 'queued', destination: 'Garage' },
		]);
		expect(task.queuedCount).toBe(1);

		finish(done('returned from Jonas and moved'));
		await task.whenIdle();
		expect(task.visitRows[0]).toMatchObject({
			status: 'done',
			label: 'returned from Jonas and moved',
			canUndo: true,
		});
		expect(store.moveLog).toHaveLength(1);
		expect(store.moveLog[0]).toMatchObject({ destination: 'Garage', itemId: 'i1' });
		expect(task.doneCount).toBe(1);
		expect(refresh).toHaveBeenCalledTimes(1);
	});

	it('shows "already here" as a grey row without Undo, and keeps it in the log', async () => {
		const { task, store } = await ready();
		outcomes.push({ kind: 'noop', label: 'already here', name: 'Drill', photoId: null });
		await task.handleCode(code('drill'));
		await task.whenIdle();
		expect(task.visitRows[0]).toMatchObject({
			status: 'noop',
			label: 'already here',
			canUndo: false,
		});
		expect(store.moveLog).toMatchObject([{ status: 'noop' }]);
		expect(task.doneCount).toBe(0);
	});

	it("shows a failure with its reason; Retry redoes it to that row's own destination", async () => {
		const { task } = await ready();
		outcomes.push({ kind: 'failed', reason: 'Homebox is down' });
		await task.handleCode(code('drill'));
		await task.whenIdle();
		expect(task.visitRows[0]).toMatchObject({
			status: 'failed',
			reason: 'Homebox is down',
			canRetry: true,
			canUndo: false,
		});

		await task.handleCode(code('attic')); // the Destination changes meanwhile
		await task.retry(task.visitRows[0].key);
		await task.whenIdle();

		expect(fileUnder).toHaveBeenLastCalledWith('i1', expect.objectContaining({ id: 'garage' }));
		expect(task.visitRows[0]).toMatchObject({ status: 'done', destination: 'Garage' });
	});

	it('changing the Destination never touches rows already filed', async () => {
		const { task } = await ready();
		await task.handleCode(code('drill'));
		await task.whenIdle();
		await task.handleCode(code('attic'));
		expect(fileUnder).toHaveBeenCalledTimes(1);
		expect(task.visitRows[0].destination).toBe('Garage');
	});

	it('undo restores the snapshot and marks the row undone', async () => {
		const { task } = await ready();
		await task.handleCode(code('drill'));
		await task.whenIdle();
		await task.undo(task.visitRows[0].key);
		expect(mocks.undoState).toHaveBeenCalledWith('i1', snapshot, { force: true });
		expect(task.visitRows[0]).toMatchObject({ undone: true, canUndo: false });
		expect(task.doneCount).toBe(0);
	});

	it('reports an undo that fails and leaves the row undoable', async () => {
		const { task } = await ready();
		await task.handleCode(code('drill'));
		await task.whenIdle();
		mocks.undoState.mockRejectedValueOnce(new Error('nope'));
		await task.undo(task.visitRows[0].key);
		expect(toast).toHaveBeenCalledWith('nope', 'error');
		expect(task.visitRows[0]).toMatchObject({ undone: false, canUndo: true });
	});
});

describe('Undo rules', () => {
	async function ready() {
		const made = makeTask();
		await made.task.start();
		await made.task.handleCode(code('garage'));
		return made;
	}
	const scanDrill = async (task: MoveTask) => {
		await task.handleCode(code('drill'));
		await task.whenIdle();
	};

	it('greys an older row once the item is filed again, and gives Undo back when the newer one is undone', async () => {
		const { task } = await ready();
		await scanDrill(task);
		await task.handleCode(code('attic'));
		await scanDrill(task);

		const [newer, older] = task.visitRows;
		expect(newer).toMatchObject({ canUndo: true, changedAgain: false });
		expect(older).toMatchObject({ canUndo: false, changedAgain: true, destination: 'Garage' });

		await task.undo(newer.key);
		expect(task.visitRows[0]).toMatchObject({ undone: true, canUndo: false });
		expect(task.visitRows[1]).toMatchObject({ canUndo: true, changedAgain: false });
	});

	it('files a fresh row when the newest row of the item is undone', async () => {
		const { task } = await ready();
		await scanDrill(task);
		await task.undo(task.visitRows[0].key);
		await scanDrill(task);
		expect(task.visitRows).toHaveLength(2);
		expect(task.visitRows[0]).toMatchObject({ canUndo: true, undone: false });
		expect(task.visitRows[1]).toMatchObject({ undone: true, canUndo: false });
	});

	it('does not let a no-op or failed scan take Undo from the row before', async () => {
		const { task } = await ready();
		await scanDrill(task);
		outcomes.push({ kind: 'noop', label: 'already here', name: 'Drill', photoId: null });
		await scanDrill(task);
		outcomes.push({ kind: 'failed', reason: 'down' });
		await scanDrill(task);
		expect(task.visitRows.map((r) => r.canUndo)).toEqual([false, false, true]);
	});

	it('Undo last undoes the newest row that still has Undo, skipping grey, no-op, failed and undone rows', async () => {
		const { task } = await ready();
		codes.saw = { kind: 'item', itemId: 'i2', name: 'Saw', photoId: null };
		codes.hammer = { kind: 'item', itemId: 'i3', name: 'Hammer', photoId: null };
		await task.handleCode(code('saw')); // i2, will be undone
		await task.whenIdle();
		await task.handleCode(code('hammer')); // i3 done, stays undoable
		await task.whenIdle();
		await scanDrill(task); // i1 older row, goes grey
		await task.handleCode(code('attic'));
		await scanDrill(task); // i1 newer row, undone below
		await task.undo(task.visitRows[0].key);
		outcomes.push({ kind: 'noop', label: 'already here', name: 'Saw', photoId: null });
		await task.handleCode(code('saw')); // no-op row on top
		await task.whenIdle();
		outcomes.push({ kind: 'failed', reason: 'down' });
		await task.handleCode(code('hammer')); // failed row on top
		await task.whenIdle();
		mocks.undoState.mockClear();

		// Newest to oldest: failed hammer, no-op saw, undone drill, drill (Undo again), hammer, saw.
		expect(task.canUndoLast).toBe(true);
		await task.undoLast();
		const undone = task.visitRows.filter((r) => r.undone).map((r) => r.itemId);
		expect(mocks.undoState).toHaveBeenCalledTimes(1);
		expect(mocks.undoState.mock.calls[0][0]).toBe('i1');
		expect(undone.sort()).toEqual(['i1', 'i1']);
	});

	it('cannot undo last when nothing has Undo', async () => {
		const { task } = await ready();
		expect(task.canUndoLast).toBe(false);
		await task.undoLast();
		expect(mocks.undoState).not.toHaveBeenCalled();
	});
});

describe('the log after a reload', () => {
	it('brings back every kind of row, with grey and undone state and the same buttons', async () => {
		const first = makeTask();
		await first.task.start();
		await first.task.handleCode(code('garage'));
		await first.task.handleCode(code('drill'));
		await first.task.whenIdle();
		await first.task.handleCode(code('attic'));
		await first.task.handleCode(code('drill'));
		await first.task.whenIdle();
		outcomes.push({ kind: 'noop', label: 'already here', name: 'Drill', photoId: null });
		await first.task.handleCode(code('drill'));
		await first.task.whenIdle();
		outcomes.push({ kind: 'failed', reason: 'Homebox is down' });
		await first.task.handleCode(code('drill'));
		await first.task.whenIdle();

		const second = makeTask();
		await second.task.start();
		expect(second.task.earlierRows).toMatchObject([
			{ status: 'failed', reason: 'Homebox is down', canRetry: true, canUndo: false },
			{ status: 'noop', label: 'already here', canUndo: false, canRetry: false },
			{ status: 'done', destination: 'Attic', canUndo: true },
			{ status: 'done', destination: 'Garage', canUndo: false, changedAgain: true },
		]);
	});

	it('retries a failed row from an earlier visit under its own destination', async () => {
		const first = makeTask();
		await first.task.start();
		await first.task.handleCode(code('garage'));
		outcomes.push({ kind: 'failed', reason: 'down' });
		await first.task.handleCode(code('drill'));
		await first.task.whenIdle();

		const second = makeTask();
		await second.task.start();
		await second.task.handleCode(code('attic'));
		await second.task.retry(second.task.earlierRows[0].key);
		await second.task.whenIdle();
		expect(fileUnder).toHaveBeenLastCalledWith('i1', expect.objectContaining({ id: 'garage' }));
		expect(second.task.visitRows[0]).toMatchObject({ status: 'done', destination: 'Garage' });
		expect(second.store.moveLog).toHaveLength(1);
	});

	it('keeps an undone row undone', async () => {
		const first = makeTask();
		await first.task.start();
		await first.task.handleCode(code('garage'));
		await first.task.handleCode(code('drill'));
		await first.task.whenIdle();
		await first.task.undo(first.task.visitRows[0].key);
		const second = makeTask();
		await second.task.start();
		expect(second.task.earlierRows[0]).toMatchObject({ undone: true, canUndo: false });
	});
});

describe('the next visit', () => {
	it('shows earlier visits under "earlier", with Undo, and starts the count again', async () => {
		const first = makeTask();
		await first.task.start();
		await first.task.handleCode(code('garage'));
		await first.task.handleCode(code('drill'));
		await first.task.whenIdle();

		const second = makeTask();
		await second.task.start();
		expect(second.task.visitRows).toHaveLength(0);
		expect(second.task.doneCount).toBe(0);
		expect(second.task.earlierRows).toMatchObject([
			{ name: 'Drill', destination: 'Garage', status: 'done', canUndo: true },
		]);

		await second.task.undo(second.task.earlierRows[0].key);
		expect(second.task.earlierRows[0].undone).toBe(true);
	});
});

describe('leaving', () => {
	it('Done goes back to where the task was opened from, Home by default', async () => {
		const { task } = makeTask();
		expect(task.doneTarget).toBe('/');
		task.openedFrom('/location/abc');
		expect(task.doneTarget).toBe('/location/abc');
		task.openedFrom('/move');
		expect(task.doneTarget).toBe('/');
		task.openedFrom('https://evil.example/');
		expect(task.doneTarget).toBe('/');
	});
});
