import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, NetworkError } from '$lib/api/client';
import type { StateUndo } from '$lib/api/items';
import type { WriteOutcome } from '$lib/services/destinationWriter';
import { UndoStore } from '$lib/services/undoStore.svelte';
import type { MoveCode } from '$lib/scan/moveCode';
import { parseScannedCode, type ScannedCode } from '$lib/utils/scanCode';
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
const signal = vi.fn();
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
let describeFails: Error | null = null;
const checkPlace = vi.fn();
function makeTask(store = new UndoStore({ now: () => clock })) {
	return {
		store,
		task: new MoveTask({
			store,
			classify,
			fileUnder,
			describeLocation: async (id) => {
				if (describeFails) throw describeFails;
				const found = locations[id];
				if (!found) throw new Error('no such location');
				return found;
			},
			checkPlace,
			toast,
			signal,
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
	describeFails = null;
	checkPlace.mockReset().mockResolvedValue({});
	classify.mockReset().mockImplementation(async (c: { raw: string }) => codes[c.raw]);
	fileUnder.mockReset().mockImplementation(async () => outcomes.shift() ?? done());
	toast.mockReset();
	refresh.mockReset();
	signal.mockReset();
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

	it('drops an item taken off the waiting list: a Destination then files only the rest', async () => {
		codes.saw = { kind: 'item', itemId: 'i2', name: 'Saw', photoId: null };
		const { task } = makeTask();
		await task.start();
		await task.handleCode(code('drill'));
		await task.handleCode(code('saw'));
		task.removeWaiting(task.waitingRows.find((r) => r.name === 'Drill')!.key);
		expect(task.waitingRows.map((r) => r.name)).toEqual(['Saw']);

		await task.handleCode(code('garage'));
		await task.whenIdle();
		expect(fileUnder.mock.calls.map((c) => c[0])).toEqual(['i2']);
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
	it('Lend to becomes the Destination, shown as its divider text', async () => {
		const first = makeTask();
		await first.task.start();
		await first.task.setDestination({ kind: 'lend', borrower: 'Jonas', dueBack: '2026-12-01' });
		expect(first.task.destinationText).toEqual({
			title: 'Lend to Jonas',
			detail: 'since today · due back 1 Dec · items keep their place',
		});
	});

	it.each([
		{ kind: 'lend', borrower: 'Jonas' },
		{ kind: 'gone', reason: 'Sold' },
	] as const)('%o never comes back, after leaving or after a reload', async (dest) => {
		const first = makeTask();
		await first.task.start();
		await first.task.setDestination(dest);

		const reloaded = makeTask();
		await reloaded.task.start();
		expect(reloaded.task.destination).toBeNull();

		await first.task.leave();
		expect(first.store.destination).toBeNull();
		const next = makeTask(first.store);
		await next.task.start();
		expect(next.task.destination).toBeNull();
	});

	it('files a scanned item under it and names the Borrower in the row', async () => {
		const { task } = makeTask();
		await task.start();
		await task.setDestination({ kind: 'lend', borrower: 'Jonas' });
		outcomes = [done('lent')];
		expect(await task.handleCode(code('drill'))).toBe('deferred');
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

		expect(await task.handleCode(code('drill'))).toBe('deferred');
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
		refresh.mockClear();
		await task.undo(task.visitRows[0].key);
		expect(mocks.undoState).toHaveBeenCalledWith('i1', snapshot, { force: true });
		expect(refresh).toHaveBeenCalledTimes(1);
		expect(task.visitRows[0]).toMatchObject({ undone: true, canUndo: false });
		expect(task.doneCount).toBe(0);
	});

	it('reports an undo that fails and leaves the row undoable', async () => {
		const { task } = await ready();
		await task.handleCode(code('drill'));
		await task.whenIdle();
		mocks.undoState.mockRejectedValueOnce(new Error('nope'));
		refresh.mockClear();
		await task.undo(task.visitRows[0].key);
		expect(refresh).not.toHaveBeenCalled();
		expect(toast).toHaveBeenCalledWith('nope', 'error');
		expect(task.visitRows[0]).toMatchObject({ undone: false, canUndo: true });
	});
});

describe('where a moved item came from and what went along', () => {
	const from = (origin: string, inside?: number) => ({ ...done(), origin, inside }) as WriteOutcome;

	it('is on the row, and still there after a reload', async () => {
		const first = makeTask();
		await first.task.start();
		await first.task.handleCode(code('garage'));
		outcomes = [from('Shed', 6)];
		await first.task.handleCode(code('drill'));
		await first.task.whenIdle();
		expect(first.task.visitRows[0]).toMatchObject({ origin: 'Shed', inside: 6 });

		const second = makeTask();
		await second.task.start();
		expect(second.task.earlierRows[0]).toMatchObject({ origin: 'Shed', inside: 6 });
	});

	it('is empty on a row stored before it was kept', async () => {
		const { task, store } = makeTask();
		await store.add('move', {
			itemId: 'i1',
			name: 'Drill',
			photoId: null,
			label: 'moved',
			destination: 'Garage',
			snapshot,
		});
		await task.start();
		expect(task.earlierRows[0]).toMatchObject({ destination: 'Garage', origin: null, inside: 0 });
	});
});

describe('scanning an item again', () => {
	const noop = (label = 'already here'): WriteOutcome => ({
		kind: 'noop',
		label,
		name: 'Drill',
		photoId: null,
	});
	async function ready() {
		codes.saw = { kind: 'item', itemId: 'i2', name: 'Saw', photoId: null };
		const made = makeTask();
		await made.task.start();
		await made.task.handleCode(code('garage'));
		return made;
	}
	const scan = async (task: MoveTask, raw: string, outcome = done()) => {
		outcomes.push(outcome);
		await task.handleCode(code(raw));
		await task.whenIdle();
	};

	it('flashes the row it has instead of adding one, and keeps the order', async () => {
		const { task, store } = await ready();
		await scan(task, 'drill');
		await scan(task, 'saw', done('moved', 'Saw'));
		await scan(task, 'drill', noop());
		await scan(task, 'drill', noop());

		expect(task.visitRows.map((r) => r.name)).toEqual(['Saw', 'Drill']);
		expect(task.visitRows[1]).toMatchObject({
			status: 'done',
			label: 'moved',
			canUndo: true,
			repeat: { label: 'already here', times: 2 },
		});
		expect(store.moveLog).toHaveLength(2);
	});

	it('spins until the write has settled, then turns into the flash', async () => {
		const { task } = await ready();
		await scan(task, 'drill');
		let settle!: (o: WriteOutcome) => void;
		fileUnder.mockImplementationOnce(() => new Promise((r) => (settle = r)));
		await task.handleCode(code('drill'));
		expect(task.visitRows.map((r) => r.status)).toEqual(['queued', 'done']);
		expect(task.visitRows[1].repeat).toBeNull();
		await vi.waitFor(() => expect(settle).toBeDefined());
		settle(noop());
		await task.whenIdle();
		expect(task.visitRows).toHaveLength(1);
		expect(task.visitRows[0].repeat).toMatchObject({ times: 1 });
	});

	it('leaves one row for three quick scans', async () => {
		const { task } = await ready();
		outcomes = [done(), noop(), noop()];
		for (let n = 0; n < 3; n++) await task.handleCode(code('drill'));
		await task.whenIdle();
		expect(task.visitRows).toHaveLength(1);
		expect(task.visitRows[0].repeat).toMatchObject({ times: 2 });
	});

	it('gives an item that was there before one grey row, which then flashes', async () => {
		const { task } = await ready();
		await scan(task, 'drill', noop());
		expect(task.visitRows).toMatchObject([{ status: 'noop', repeat: null }]);
		await scan(task, 'drill', noop());
		expect(task.visitRows).toMatchObject([{ status: 'noop', repeat: { times: 1 } }]);
	});

	it('adds rows for a move away and back again', async () => {
		const { task } = await ready();
		await scan(task, 'drill');
		await task.handleCode(code('attic'));
		await scan(task, 'drill');
		await task.handleCode(code('garage'));
		await scan(task, 'drill');
		expect(task.visitRows.map((r) => r.destination)).toEqual(['Garage', 'Attic', 'Garage']);
		expect(task.visitRows.every((r) => r.repeat === null)).toBe(true);
	});

	it('flashes the row that counts again once a move away was undone', async () => {
		const { task } = await ready();
		await scan(task, 'drill');
		await task.handleCode(code('attic'));
		await scan(task, 'drill');
		await task.undo(task.visitRows[0].key);
		await task.handleCode(code('garage'));
		await scan(task, 'drill', noop());
		expect(task.visitRows).toHaveLength(2);
		expect(task.visitRows[1].repeat).toMatchObject({ label: 'already here' });
	});

	it('does not flash an undone row: the item gets a grey one', async () => {
		const { task } = await ready();
		await scan(task, 'drill');
		await task.undo(task.visitRows[0].key);
		await scan(task, 'drill', noop());
		expect(task.visitRows).toMatchObject([
			{ status: 'noop', repeat: null },
			{ undone: true, repeat: null },
		]);
	});

	it('works the same for Lend to and Gone', async () => {
		const { task } = await ready();
		await task.setDestination({ kind: 'lend', borrower: 'Jonas' });
		await scan(task, 'drill', done('lent'));
		await scan(task, 'drill', noop('already lent to Jonas'));
		expect(task.visitRows).toHaveLength(1);
		expect(task.visitRows[0].repeat).toEqual({ label: 'already lent to Jonas', times: 1 });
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
		expect(task.visitRows.map((r) => r.canUndo)).toEqual([false, true]);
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

		// Newest to oldest: failed hammer, no-op saw (its first row is under Garage), undone drill, drill (Undo again), hammer, saw.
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
	it('brings back failed and moved rows with the same buttons, and leaves no-ops out', async () => {
		const first = makeTask();
		await first.task.start();
		await first.task.handleCode(code('garage'));
		await first.task.handleCode(code('drill'));
		await first.task.whenIdle();
		await first.task.handleCode(code('attic'));
		await first.task.handleCode(code('drill'));
		await first.task.whenIdle();
		codes.saw = { kind: 'item', itemId: 'i2', name: 'Saw', photoId: null };
		outcomes.push({ kind: 'noop', label: 'already here', name: 'Saw', photoId: null });
		await first.task.handleCode(code('saw'));
		await first.task.whenIdle();
		outcomes.push({ kind: 'failed', reason: 'Homebox is down' });
		await first.task.handleCode(code('drill'));
		await first.task.whenIdle();

		const second = makeTask();
		await second.task.start();
		expect(second.task.earlierRows).toMatchObject([
			{ status: 'failed', reason: 'Homebox is down', canRetry: true, canUndo: false },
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
		expect(second.task.retryQuestion?.message).toBe('File Drill under Garage?');
		await second.task.retryAnyway();
		await second.task.whenIdle();
		expect(fileUnder).toHaveBeenLastCalledWith('i1', expect.objectContaining({ id: 'garage' }));
		expect(second.task.visitRows[0]).toMatchObject({ status: 'done', destination: 'Garage' });
		expect(second.store.moveLog).toHaveLength(1);
	});

	it('leaves an undone row out, and keeps it undone in the store', async () => {
		const first = makeTask();
		await first.task.start();
		await first.task.handleCode(code('garage'));
		await first.task.handleCode(code('drill'));
		await first.task.whenIdle();
		await first.task.undo(first.task.visitRows[0].key);
		const second = makeTask();
		await second.task.start();
		expect(second.task.earlierRows).toEqual([]);
		expect(second.store.moveLog[0]).toMatchObject({ undone: true });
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
		expect(second.task.earlierRows).toEqual([]);
		expect(toast).toHaveBeenCalledWith('Undone: Drill', 'success');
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

describe('the Destination after leaving', () => {
	it('keeps a location for an hour from when it was set, without a reload', async () => {
		const first = makeTask();
		await first.task.start();
		await first.task.handleCode(code('garage'));
		await first.task.leave();

		clock += 59 * 60 * 1000;
		const soon = makeTask(first.store);
		await soon.task.start();
		expect(soon.task.destinationPath).toBe('Home › Garage');
		await soon.task.leave();

		clock += 2 * 60 * 1000;
		const late = makeTask(first.store);
		await late.task.start();
		expect(late.task.destination).toBeNull();
	});
});

describe('Done', () => {
	const saw: MoveCode = { kind: 'item', itemId: 'i2', name: 'Saw', photoId: null };

	async function visit() {
		codes.saw = saw;
		const made = makeTask();
		await made.task.start();
		return made;
	}
	const scan = async (task: MoveTask, ...raw: string[]) => {
		for (const r of raw) {
			await task.handleCode(code(r));
			await task.whenIdle();
		}
		toast.mockClear();
	};

	it('clears the Destination, and Undo still works on the rows from before', async () => {
		const first = await visit();
		await scan(first.task, 'garage', 'drill');
		await first.task.finish();

		const next = makeTask(first.store);
		await next.task.start();
		expect(next.task.destination).toBeNull();
		const reloaded = makeTask();
		await reloaded.task.start();
		expect(reloaded.task.destination).toBeNull();

		await next.task.undo(next.task.earlierRows[0].key);
		expect(mocks.undoState).toHaveBeenCalledWith('i1', snapshot, { force: false });
		expect(next.task.earlierRows).toEqual([]);
	});

	it('says how many items moved to one place', async () => {
		const { task } = await visit();
		await scan(task, 'garage', 'drill', 'saw');
		await task.finish();
		expect(toast.mock.calls).toEqual([['2 moved to Garage', 'success']]);
	});

	it('counts the places when there are several', async () => {
		const { task } = await visit();
		await scan(task, 'garage', 'drill', 'attic', 'saw');
		await task.finish();
		expect(toast.mock.calls).toEqual([['2 moved to 2 places', 'success']]);
	});

	it('counts an item filed twice once, under where it ended up', async () => {
		const { task } = await visit();
		await scan(task, 'garage', 'drill', 'attic', 'drill');
		await task.finish();
		expect(toast.mock.calls).toEqual([['1 moved to Attic', 'success']]);
	});

	it.each([
		[{ kind: 'lend', borrower: 'Jonas' } as const, '2 lent to Jonas'],
		[{ kind: 'gone', reason: 'Sold' } as const, '2 marked gone'],
	])('has its own words for %o', async (dest, words) => {
		const { task } = await visit();
		await task.setDestination(dest);
		await scan(task, 'drill', 'saw');
		await task.finish();
		expect(toast.mock.calls).toEqual([[words, 'success']]);
	});

	it('joins the parts of a mixed visit, several Borrowers counted', async () => {
		codes.axe = { kind: 'item', itemId: 'i3', name: 'Axe', photoId: null };
		const { task } = await visit();
		await scan(task, 'garage', 'axe');
		await task.setDestination({ kind: 'lend', borrower: 'Jonas' });
		await scan(task, 'drill');
		await task.setDestination({ kind: 'lend', borrower: 'Ben' });
		await scan(task, 'saw');
		await task.finish();
		expect(toast.mock.calls).toEqual([['1 moved to Garage · 2 lent to 2 people', 'success']]);
	});

	it('waits for writes still under way', async () => {
		const { task } = await visit();
		await scan(task, 'garage');
		let settle!: (o: WriteOutcome) => void;
		fileUnder.mockImplementationOnce(() => new Promise((r) => (settle = r)));
		await task.handleCode(code('drill'));
		const finished = task.finish();
		await vi.waitFor(() => expect(settle).toBeDefined());
		settle(done());
		await finished;
		expect(toast.mock.calls).toEqual([['1 moved to Garage', 'success']]);
	});

	it('says nothing when nothing was moved (no-op and undone rows)', async () => {
		const { task } = await visit();
		await scan(task, 'garage', 'drill');
		await task.undo(task.visitRows[0].key);
		outcomes.push({ kind: 'noop', label: 'already here', name: 'Saw', photoId: null });
		await scan(task, 'saw');
		await task.finish();
		expect(toast).not.toHaveBeenCalled();
	});
});

describe('recent locations', () => {
	async function visit() {
		for (let n = 1; n <= 7; n++) {
			locations[`l${n}`] = { name: `Shelf ${n}`, path: ['Home'] };
			codes[`l${n}`] = { kind: 'location', locationId: `l${n}` };
		}
		const made = makeTask();
		await made.task.start();
		return made;
	}
	const scan = async (task: MoveTask, ...raw: string[]) => {
		for (const r of raw) {
			await task.handleCode(code(r));
			await task.whenIdle();
		}
	};
	const ids = (task: MoveTask) => task.recentLocations.map((l) => l.id);

	it('offers the last six locations moved to, newest first, each once', async () => {
		const { task } = await visit();
		for (const l of ['l1', 'l2', 'l3', 'l4', 'l5', 'l6', 'l7', 'l3']) await scan(task, l, 'drill');
		expect(ids(task)).toEqual(['l3', 'l7', 'l6', 'l5', 'l4', 'l2']);
		expect(task.recentLocations[0]).toEqual({ id: 'l3', name: 'Shelf 3', path: ['Home'] });
	});

	it('leaves out Lend, Gone and rows that moved nothing', async () => {
		const { task } = await visit();
		await scan(task, 'l1', 'drill');
		await scan(task, 'l2', 'drill');
		await task.undo(task.visitRows[0].key);
		outcomes.push({ kind: 'failed', reason: 'down' });
		await scan(task, 'l3', 'drill');
		await task.setDestination({ kind: 'lend', borrower: 'Jonas' });
		await scan(task, 'drill');
		await task.setDestination({ kind: 'gone', reason: 'Sold' });
		await scan(task, 'drill');
		expect(ids(task)).toEqual(['l1']);
	});

	it('says so when a tapped location was deleted, and stops offering it', async () => {
		const { task } = await visit();
		await scan(task, 'l1', 'drill', 'l2', 'drill');
		await task.finish();
		toast.mockClear();
		describeFails = new ApiError(404, 'No item or location with that ID');

		expect(await task.setLocation('l2')).toBe(false);
		expect(toast).toHaveBeenCalledWith('Shelf 2 is not there any more', 'error');
		expect(ids(task)).toEqual(['l1']);
		expect(task.destination).toBeNull();
	});

	it('keeps offering a location that only could not be read', async () => {
		const { task } = await visit();
		await scan(task, 'l1', 'drill');
		await task.finish();
		describeFails = new TypeError('offline');
		await task.setLocation('l1');
		expect(toast).toHaveBeenCalledWith('Could not read that location', 'error');
		expect(ids(task)).toEqual(['l1']);
	});
});

describe('filing without a tag', () => {
	const saw = { itemId: 'i2', name: 'Saw', photoId: null };

	it('files a picked item at once, with Undo', async () => {
		const { task } = makeTask();
		await task.start();
		await task.handleCode(code('garage'));
		outcomes = [done('moved', 'Saw')];
		task.fileItem(saw);
		await task.whenIdle();

		expect(fileUnder).toHaveBeenCalledWith('i2', expect.objectContaining({ id: 'garage' }));
		const [row] = task.visitRows;
		expect(row).toMatchObject({ name: 'Saw', status: 'done', canUndo: true });
		await task.undo(row.key);
		expect(task.visitRows[0].undone).toBe(true);
	});

	it('keeps a picked item waiting without a Destination', async () => {
		const { task } = makeTask();
		await task.start();
		task.fileItem(saw);
		task.fileItem(saw);
		expect(task.waitingRows.map((r) => r.name)).toEqual(['Saw']);
		expect(fileUnder).not.toHaveBeenCalled();
	});

	const match = {
		id: 'i2',
		name: 'Saw',
		assetId: null,
		thumbnailId: null,
		archived: false,
		path: [],
	};

	async function choosing() {
		codes.shared = { kind: 'choose', items: [match, { ...match, id: 'i3' }] };
		codes.saw = { kind: 'item', itemId: 'i2', name: 'Saw', photoId: null };
		const made = makeTask();
		await made.task.start();
		await made.task.handleCode(code('garage'));
		expect(await made.task.handleCode(code('shared'))).toBe(true);
		expect(made.task.choices?.map((m) => m.id)).toEqual(['i2', 'i3']);
		return made;
	}

	it('takes a listed item tag as the pick (M6)', async () => {
		const { task } = await choosing();
		expect(await task.handleCode(code('saw'))).toBe('deferred');
		await task.whenIdle();
		expect(task.choices).toBeNull();
		expect(fileUnder).toHaveBeenCalledWith('i2', expect.objectContaining({ id: 'garage' }));
		expect(signal.mock.calls).toEqual([['moved']]);
	});

	it('holds other scans until the list closes, then handles them in order (M6)', async () => {
		const { task } = await choosing();
		await task.handleCode(code('drill'));
		await task.handleCode(code('attic'));
		expect(task.heldCount).toBe(2);
		expect(fileUnder).not.toHaveBeenCalled();

		task.pick({ itemId: 'i3', name: 'Saw', photoId: null });
		task.closeChoices();
		await vi.waitFor(() => expect(task.destination).toMatchObject({ id: 'attic' }));
		await task.whenIdle();
		expect(task.heldCount).toBe(0);
		// The held drill was scanned before the attic code: it goes to the garage.
		expect(fileUnder.mock.calls.map((c) => [c[0], c[1].id])).toEqual([
			['i3', 'garage'],
			['i1', 'garage'],
		]);
	});

	it('starts a visit with no choices open', async () => {
		codes.shared = { kind: 'choose', items: [match] };
		const { task } = makeTask();
		await task.start();
		await task.handleCode(code('shared'));
		await task.start();
		expect(task.choices).toBeNull();
	});
});

/** A request that never got an answer, as the API client throws it. */
const offline = () =>
	Object.assign(new Error('Network error'), { name: 'NetworkError', isTimeout: false });

/** A visit with the garage as its Destination, and a saw and an axe to scan. */
async function inGarage() {
	codes.saw = { kind: 'item', itemId: 'i2', name: 'Saw', photoId: null };
	codes.axe = { kind: 'item', itemId: 'i3', name: 'Axe', photoId: null };
	const made = makeTask();
	await made.task.start();
	await made.task.handleCode(code('garage'));
	return made;
}
const scanIn = async (task: MoveTask, raw: string, outcome?: WriteOutcome) => {
	if (outcome) outcomes.push(outcome);
	await task.handleCode(code(raw));
	await task.whenIdle();
};
const failed: WriteOutcome = { kind: 'failed', reason: 'Homebox failed' };
const already: WriteOutcome = { kind: 'noop', label: 'already here', name: 'Drill', photoId: null };

describe('a failed row and what was filed since (M1)', () => {
	it('is retired once the item has a newer row, and names its Destination', async () => {
		const { task } = await inGarage();
		await task.handleCode(code('attic'));
		await scanIn(task, 'drill', failed);
		await task.handleCode(code('garage'));
		await scanIn(task, 'drill');

		expect(task.visitRows[1]).toMatchObject({
			status: 'failed',
			destination: 'Attic',
			retired: true,
			canRetry: false,
		});
		await task.retry(task.visitRows[1].key);
		expect(fileUnder).toHaveBeenCalledTimes(2);
		expect(task.notMovedCount).toBe(0);
	});

	it('is retired by a scan that finds the item already there', async () => {
		const { task } = await inGarage();
		await scanIn(task, 'drill');
		await task.handleCode(code('attic'));
		await scanIn(task, 'drill', failed);
		await task.handleCode(code('garage'));
		await scanIn(task, 'drill', already);

		expect(task.visitRows.map((r) => [r.status, r.canRetry])).toEqual([
			['noop', false],
			['failed', false],
			['done', false],
		]);
	});

	it('stays retired after a reload', async () => {
		const first = await inGarage();
		await scanIn(first.task, 'drill', failed);
		await scanIn(first.task, 'drill');
		const next = makeTask();
		await next.task.start();
		expect(next.task.earlierRows.map((r) => r.canRetry)).toEqual([false, false]);
		expect(next.task.notFiled.count).toBe(0);
	});
});

describe('Undo of this visit and earlier ones (M2, M8)', () => {
	async function later() {
		const first = await inGarage();
		await scanIn(first.task, 'drill');
		const next = makeTask(first.store);
		await next.task.start();
		return next;
	}

	it('Undo last leaves earlier visits alone and is off at none done', async () => {
		const { task } = await later();
		expect(task.canUndoLast).toBe(false);
		await task.undoLast();
		expect(mocks.undoState).not.toHaveBeenCalled();
	});

	it('asks before undoing an earlier row whose item changed since', async () => {
		const { task } = await later();
		mocks.undoState.mockRejectedValueOnce(new ApiError(409, 'changed'));
		await task.undo(task.earlierRows[0].key);
		expect(task.undoQuestion).toMatchObject({ name: 'Drill' });
		expect(task.earlierRows[0].undone).toBe(false);

		await task.undoAnyway();
		expect(mocks.undoState).toHaveBeenLastCalledWith('i1', snapshot, { force: true });
		expect(task.undoQuestion).toBeNull();
		expect(task.earlierRows).toEqual([]);
	});

	it('can leave it as it is', async () => {
		const { task } = await later();
		mocks.undoState.mockRejectedValueOnce(new ApiError(409, 'changed'));
		await task.undo(task.earlierRows[0].key);
		task.cancelUndo();
		expect(task.undoQuestion).toBeNull();
		expect(mocks.undoState).toHaveBeenCalledTimes(1);
	});
});

describe('the scan signal (M4)', () => {
	it.each([
		['moved', done()],
		['already', already],
		['returned', { ...done('returned from Jonas'), highlight: true } as WriteOutcome],
		['failed', failed],
	])('is %s once the write settles', async (kind, outcome) => {
		const { task } = await inGarage();
		let settle!: (o: WriteOutcome) => void;
		fileUnder.mockImplementationOnce(() => new Promise((r) => (settle = r)));
		expect(await task.handleCode(code('drill'))).toBe('deferred');
		await vi.waitFor(() => expect(settle).toBeDefined());
		expect(signal).not.toHaveBeenCalled();
		settle(outcome);
		await vi.waitFor(() => expect(signal.mock.calls).toEqual([[kind]]));
	});

	it('is already there too when the row only flashes', async () => {
		const { task } = await inGarage();
		await scanIn(task, 'drill');
		await scanIn(task, 'drill', already);
		await vi.waitFor(() => expect(signal.mock.calls).toEqual([['moved'], ['already']]));
	});
});

describe('a lookup under way or without a connection (M12, M3, M15)', () => {
	it('shows a Looking up row at once', async () => {
		const { task } = await inGarage();
		let found!: (c: MoveCode) => void;
		classify.mockImplementationOnce(() => new Promise((r) => (found = r)));
		const handled = task.handleCode(code('000-022'));
		expect(task.visitRows).toMatchObject([{ status: 'looking', name: '000-022' }]);
		found(codes.drill);
		await handled;
		await task.whenIdle();
		expect(task.visitRows).toMatchObject([{ status: 'done', name: 'Drill' }]);
	});

	const lost = () => {
		throw offline();
	};

	it('keeps each lost scan as a failed row, through a reload', async () => {
		const { task } = await inGarage();
		classify.mockImplementation(async () => lost());
		for (const c of ['drill', 'saw', 'axe', 'axe']) await task.handleCode(code(c));
		expect(task.visitRows.map((r) => [r.name, r.status, r.destination])).toEqual([
			['axe', 'failed', 'Garage'],
			['saw', 'failed', 'Garage'],
			['drill', 'failed', 'Garage'],
		]);
		expect(task.notFiled).toEqual({ count: 3, offline: true });
		expect(task.notMovedCount).toBe(3);
		expect(signal).toHaveBeenLastCalledWith('failed');

		const next = makeTask();
		await next.task.start();
		// Retry all is for the new visit's own rows: these are retried one by one.
		expect(next.task.notFiled.count).toBe(0);
		expect(next.task.earlierRows.every((r) => r.canRetry)).toBe(true);
	});

	it('Retry looks the code up and files under the Destination of scan time', async () => {
		const { task } = await inGarage();
		classify.mockImplementationOnce(async () => lost());
		await task.handleCode(code('drill'));
		await task.handleCode(code('attic'));
		await task.retry(task.visitRows[0].key);
		expect(fileUnder).toHaveBeenCalledWith('i1', expect.objectContaining({ id: 'garage' }));
		expect(task.visitRows).toMatchObject([{ name: 'Drill', status: 'done' }]);
		expect(task.notFiled.count).toBe(0);
	});

	it('Retry all files them oldest first, and a location among them takes the later ones', async () => {
		const { task } = await inGarage();
		classify.mockImplementation(async () => lost());
		for (const c of ['drill', 'attic', 'saw']) await task.handleCode(code(c));
		classify.mockImplementation(async (c: { raw: string }) => codes[c.raw]);

		await task.retryAll();
		expect(fileUnder.mock.calls.map((c) => [c[0], c[1].id])).toEqual([
			['i1', 'garage'],
			['i2', 'attic'],
		]);
		expect(task.destination).toMatchObject({ id: 'attic' });
		expect(task.visitRows.map((r) => r.status)).toEqual(['done', 'done']);
	});

	it('Retry all redoes failed writes too', async () => {
		const { task } = await inGarage();
		await scanIn(task, 'drill', failed);
		await scanIn(task, 'saw', failed);
		await task.retryAll();
		expect(task.visitRows.map((r) => r.status)).toEqual(['done', 'done']);
	});

	it('a location that cannot be read without a connection is kept too', async () => {
		const { task } = await inGarage();
		describeFails = offline();
		await task.handleCode(code('attic'));
		expect(task.visitRows).toMatchObject([{ status: 'failed', name: 'attic' }]);
	});
});

describe('Done with rows that failed (M7) and counting things (M17)', () => {
	it('says how many were not moved', async () => {
		const { task } = await inGarage();
		await scanIn(task, 'drill');
		await scanIn(task, 'saw', failed);
		toast.mockClear();
		await task.finish();
		expect(toast.mock.calls).toEqual([['1 moved to Garage · 1 not moved', 'warning']]);
	});

	it('counts an item filed twice as one thing done', async () => {
		const { task } = await inGarage();
		await scanIn(task, 'drill');
		await task.handleCode(code('attic'));
		await scanIn(task, 'drill');
		expect(task.doneCount).toBe(1);
	});
});

describe('coming back within the hour (M21)', () => {
	async function back(minutes = 40) {
		await inGarage();
		clock += minutes * 60_000;
		const next = makeTask();
		await next.task.start();
		return next;
	}

	it('says where it is still moving to until answered', async () => {
		const { task } = await back();
		expect(task.resumed).toEqual({ name: 'Garage', minutesAgo: 40 });
		await task.keepDestination();
		expect(task.resumed).toBeNull();
		expect(task.destination).toMatchObject({ id: 'garage' });
	});

	it('Clear drops it', async () => {
		const { task, store } = await back();
		await task.clearDestination();
		expect(task.resumed).toBeNull();
		expect(store.destination).toBeNull();
	});

	it('a scan before the answer files as if Keep was tapped', async () => {
		const { task } = await back();
		await scanIn(task, 'drill');
		expect(task.resumed).toBeNull();
		expect(fileUnder).toHaveBeenCalledWith('i1', expect.objectContaining({ id: 'garage' }));
	});
});

describe('scans behind a slow lookup (M12)', () => {
	/** Holds the lookup of one code until `release`. */
	function slow(raw: string) {
		let release!: () => void;
		const held = new Promise<void>((resolve) => (release = resolve));
		classify.mockImplementation(async (c: { raw: string }) => {
			if (c.raw === raw) await held;
			return codes[c.raw];
		});
		return { release };
	}

	beforeEach(() => {
		codes.saw = { kind: 'item', itemId: 'i2', name: 'Saw', photoId: null };
	});

	it('shows each row at once and files in scan order', async () => {
		const { task } = makeTask();
		await task.start();
		await task.handleCode(code('garage'));
		const { release } = slow('drill');
		const first = task.handleCode(code('drill'));
		const second = task.handleCode(code('saw'));
		expect(task.visitRows.map((r) => [r.name, r.status])).toEqual([
			['saw', 'looking'],
			['drill', 'looking'],
		]);
		expect(fileUnder).not.toHaveBeenCalled();
		release();
		await Promise.all([first, second]);
		await task.whenIdle();
		expect(fileUnder.mock.calls.map((c) => c[0])).toEqual(['i1', 'i2']);
	});

	it('a location code changes the Destination of the codes after it only', async () => {
		const { task } = makeTask();
		await task.start();
		await task.handleCode(code('garage'));
		const { release } = slow('drill');
		const scans = [code('drill'), code('attic'), code('saw')].map((c) => task.handleCode(c));
		release();
		await Promise.all(scans);
		await task.whenIdle();
		expect(fileUnder.mock.calls.map((c) => [c[0], c[1].id])).toEqual([
			['i1', 'garage'],
			['i2', 'attic'],
		]);
	});
});

describe('a collection switch or a logout', () => {
	it('drops waiting items, held codes and lookups still out, and nothing of them is written', async () => {
		const { task, store } = makeTask();
		await task.start();
		await task.handleCode(code('drill'));
		let release!: () => void;
		classify.mockImplementation(async () => {
			await new Promise<void>((resolve) => (release = resolve));
			return codes.drill;
		});
		const pending = task.handleCode(code('drill'));
		task.reset();
		await store.clear();
		release();
		await pending;
		await task.whenIdle();
		expect(task.waitingCount).toBe(0);
		expect(task.visitRows).toEqual([]);
		expect(fileUnder).not.toHaveBeenCalled();
		expect(store.moveLog).toEqual([]);
	});

	it('the stored log and Destination do not come back', async () => {
		const { task, store } = makeTask();
		await task.start();
		await task.handleCode(code('garage'));
		await task.handleCode(code('drill'));
		await task.whenIdle();
		task.reset();
		await store.clear();
		const next = makeTask();
		await next.task.start();
		expect(next.task.destination).toBeNull();
		expect(next.task.earlierRows).toEqual([]);
		expect(next.task.recentLocations).toEqual([]);
	});
});

describe('the finish screen (M24)', () => {
	it('lists what moved where, and Undo all takes it back newest first', async () => {
		codes.saw = { kind: 'item', itemId: 'i2', name: 'Saw', photoId: null };
		const { task } = makeTask();
		await task.start();
		await task.handleCode(code('garage'));
		await task.handleCode(code('drill'));
		await task.whenIdle();
		await task.handleCode(code('attic'));
		await task.handleCode(code('saw'));
		outcomes.push(done(), { kind: 'failed', reason: 'down' });
		await task.whenIdle();
		task.showFinish();
		expect(task.finishing).toBe(true);
		expect(task.finishGroups.map((g) => [g.title, g.rows.map((r) => r.name)])).toEqual([
			['Attic', ['Drill']],
			['Garage', ['Drill']],
		]);
		await task.undoAll();
		expect(mocks.undoState).toHaveBeenCalledTimes(2);
		expect(task.finishGroups).toEqual([]);
	});

	it('Next box starts a new visit without a Destination and keeps what still waits', async () => {
		const { task } = makeTask();
		await task.start();
		await task.handleCode(code('drill'));
		task.showFinish();
		expect(task.finishLine).toBe('1 still waiting');
		await task.nextBox();
		expect(task.finishing).toBe(false);
		expect(task.destination).toBeNull();
		expect(task.waitingCount).toBe(1);
	});
});

describe('names that do not say which place (M9)', () => {
	it('adds the parent in the toast and on both ends of a row', async () => {
		locations.shelf = { name: 'Shelf A', path: ['Workbench'] };
		const store = new UndoStore({ now: () => clock });
		const task = new MoveTask({
			store,
			classify,
			fileUnder,
			describeLocation: async (id) => locations[id],
			loadPlaces: async () => [
				{ id: 'shelf', name: 'Shelf A', path: ['Workbench'] },
				{ id: 'old', name: 'Shelf A', path: ['Basement'] },
			],
			checkPlace,
			toast,
			signal,
			refresh,
			now: () => clock,
		});
		codes.shelf = { kind: 'location', locationId: 'shelf' };
		outcomes.push({ ...(done() as Extract<WriteOutcome, { kind: 'done' }>), origin: 'Shelf A' });
		await task.start();
		await task.handleCode(code('shelf'));
		await task.handleCode(code('drill'));
		await task.whenIdle();
		expect(toast).toHaveBeenCalledWith('Destination: Workbench › Shelf A', 'success');
		expect(task.visitRows[0]).toMatchObject({
			origin: 'Basement › Shelf A',
			destination: 'Workbench › Shelf A',
		});
		delete locations.shelf;
	});
});

describe('codes as the scanner parses them', () => {
	const LOCATION = 'l0a1b2c3d-0000-4000-8000-000000000001';

	it('keeps the log when asset tags and location codes are scanned', async () => {
		const { task, store } = makeTask();
		classify.mockImplementation(async (c: ReturnType<typeof parseScannedCode>) =>
			c.kind === 'location'
				? { kind: 'location', locationId: 'attic' }
				: c.kind === 'asset' && c.assetId === '000-022'
					? { kind: 'item', itemId: 'i2', name: 'Saw', photoId: null }
					: codes.drill
		);
		await task.start();
		await task.setLocation('garage');
		outcomes = [done(), done('moved', 'Saw')];

		await task.handleCode(parseScannedCode('000-021'));
		await task.whenIdle();
		await task.handleCode(parseScannedCode('000-022'));
		await task.whenIdle();
		await task.handleCode(parseScannedCode(LOCATION));

		expect(task.visitRows.map((r) => r.name)).toEqual(['Saw', 'Drill']);
		expect(store.moveLog).toHaveLength(2);
	});

	it('a lookup that works drops only the failed row of that very tag', async () => {
		const { task } = makeTask();
		await task.start();
		await task.setLocation('garage');
		classify.mockRejectedValue(new ApiError(503, 'Homebox is down'));
		await task.handleCode(parseScannedCode('000-021'));
		await task.handleCode(parseScannedCode('000-022'));
		await task.handleCode(parseScannedCode(LOCATION));
		expect(task.visitRows.filter((r) => r.status === 'failed')).toHaveLength(3);
		expect(task.visitRows.map((r) => r.name)).not.toContain(undefined);

		classify.mockReset().mockResolvedValue(codes.drill);
		await task.handleCode(parseScannedCode('000-021'));
		await task.whenIdle();
		expect(task.visitRows.filter((r) => r.status === 'failed')).toHaveLength(2);
	});
});

describe('Retry of an earlier visit (#213 review)', () => {
	const offline = () => new NetworkError('No connection', new Error('offline'));
	const DAY = 24 * 60 * 60 * 1000;
	const drillCode = parseScannedCode('000-012')!;
	const atticCode = parseScannedCode('https://hb.example/location/aaaaaaaa-1111')!;

	/** A visit that left `failing` unfiled under the Attic, five days ago; then Garage is set. */
	async function laterVisit(failing: ReturnType<typeof code> | typeof drillCode) {
		const first = makeTask();
		await first.task.start();
		await first.task.handleCode(code('attic'));
		classify.mockRejectedValueOnce(offline());
		await first.task.handleCode(failing);
		await first.task.whenIdle();
		clock += 5 * DAY;
		const later = makeTask();
		await later.task.start();
		await later.task.handleCode(code('garage'));
		return later;
	}

	beforeEach(() => {
		codes['000-012'] = codes.drill;
		classify.mockImplementation(async (c: ScannedCode) =>
			c.kind === 'location'
				? { kind: 'location', locationId: 'attic' }
				: codes[c.kind === 'asset' ? c.assetId : (c as { raw: string }).raw]
		);
	});

	it('Retry all and its count leave earlier visits alone', async () => {
		const { task } = await laterVisit(drillCode);
		expect(task.earlierRows).toHaveLength(1);
		expect(task.notFiled.count).toBe(0);
		await task.retryAll();
		expect(fileUnder).not.toHaveBeenCalled();
	});

	it('Retry on an earlier row asks first, naming where it would go', async () => {
		const { task } = await laterVisit(drillCode);
		await task.retry(task.earlierRows[0].key);
		expect(task.retryQuestion?.message).toBe('File Drill under Attic?');
		expect(fileUnder).not.toHaveBeenCalled();

		task.cancelRetry();
		expect(task.retryQuestion).toBeNull();
		expect(task.earlierRows).toHaveLength(1);

		await task.retry(task.earlierRows[0].key);
		await task.retryAnyway();
		expect(fileUnder).toHaveBeenCalledWith('i1', expect.objectContaining({ id: 'attic' }));
		expect(task.destination).toMatchObject({ id: 'garage' });
	});

	it('an earlier location row never changes the Destination without the question', async () => {
		const { task } = await laterVisit(atticCode);
		await task.retry(task.earlierRows[0].key);
		expect(task.retryQuestion?.message).toBe('Make Attic the Destination?');
		expect(task.destination).toMatchObject({ id: 'garage' });

		await task.retryAnyway();
		expect(task.destination).toMatchObject({ id: 'attic' });
	});

	it('an earlier row that fails again stays out of Retry all and asks again', async () => {
		const { task } = await laterVisit(drillCode);
		outcomes = [{ kind: 'failed', reason: 'Homebox is busy' }];
		await task.retry(task.earlierRows[0].key);
		await task.retryAnyway();
		expect(task.notFiled.count).toBe(0);
		await task.retry(task.visitRows[0].key);
		expect(task.retryQuestion).not.toBeNull();
		expect(fileUnder).toHaveBeenCalledTimes(1);
	});
});

describe('a location scanned again after its scan failed (#213 review)', () => {
	const offline = () => new NetworkError('No connection', new Error('offline'));

	async function failedGarage() {
		codes.saw = { kind: 'item', itemId: 'i2', name: 'Saw', photoId: null };
		const made = makeTask();
		await made.task.start();
		await made.task.handleCode(code('attic'));
		classify.mockRejectedValueOnce(offline()).mockRejectedValueOnce(offline());
		await made.task.handleCode(code('garage'));
		await made.task.handleCode(code('drill'));
		return made;
	}
	const filedUnder = () => fileUnder.mock.calls.map((c) => [c[0], c[1].id]);

	it('takes the unfiled rows scanned after the failed one', async () => {
		const { task } = await failedGarage();
		await task.handleCode(code('garage'));
		await task.retryAll();
		expect(filedUnder()).toEqual([['i1', 'garage']]);
	});

	it('takes a failed write scanned after it too', async () => {
		const { task } = await failedGarage();
		outcomes = [{ kind: 'failed', reason: 'No connection', offline: true }];
		await task.handleCode(code('saw'));
		await task.whenIdle();
		await task.handleCode(code('garage'));
		fileUnder.mockClear();
		await task.retryAll();
		expect(filedUnder()).toEqual([
			['i1', 'garage'],
			['i2', 'garage'],
		]);
	});

	it('stops where another Destination was chosen, even the old one again', async () => {
		const { task } = await failedGarage();
		await task.handleCode(code('attic'));
		classify.mockRejectedValueOnce(offline());
		await task.handleCode(code('saw'));
		await task.handleCode(code('garage'));
		await task.retryAll();
		expect(filedUnder()).toEqual([
			['i1', 'garage'],
			['i2', 'attic'],
		]);
	});
});

describe('a refusal that can never work (#213 review)', () => {
	it('says why, has no Retry and is not counted', async () => {
		const { task } = makeTask();
		await task.start();
		await task.handleCode(code('garage'));
		outcomes = [{ kind: 'failed', reason: "Box can't go inside itself", final: true }];
		await task.handleCode(code('drill'));
		await task.whenIdle();
		expect(task.visitRows[0]).toMatchObject({
			status: 'failed',
			reason: "Box can't go inside itself",
			final: true,
			canRetry: false,
		});
		expect(task.notFiled.count).toBe(0);
		expect(task.notMovedCount).toBe(0);
		expect(signal).toHaveBeenLastCalledWith('failed');
	});
});

describe('a restored Destination that is gone (#213 review)', () => {
	async function restored() {
		const first = makeTask();
		await first.task.start();
		await first.task.setDestination({
			kind: 'location',
			id: 'box',
			name: 'Toolbox',
			path: [],
			container: true,
		});
		return makeTask();
	}

	it('is dropped with a sentence', async () => {
		const later = await restored();
		checkPlace.mockRejectedValue(new ApiError(404, 'That is no longer there'));
		await later.task.start();
		await vi.waitFor(() => expect(later.task.destination).toBeNull());
		expect(checkPlace).toHaveBeenCalledWith('box');
		expect(toast).toHaveBeenCalledWith('Toolbox is not there any more', 'error');
		expect(later.task.resumed).toBeNull();
	});

	it('is kept when it cannot be checked without a connection', async () => {
		const later = await restored();
		checkPlace.mockRejectedValue(new NetworkError('No connection', new Error('offline')));
		await later.task.start();
		await later.task.checkDestination();
		expect(later.task.destination).toMatchObject({ id: 'box' });
		expect(toast).not.toHaveBeenCalledWith(expect.stringContaining('not there'), 'error');
	});
});
