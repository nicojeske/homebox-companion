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

	it('refuses an item with no Destination and says why', async () => {
		const { task } = makeTask();
		await task.start();
		expect(await task.handleCode(code('drill'))).toBe(false);
		expect(toast).toHaveBeenCalledWith('Scan a location first', 'warning');
		expect(fileUnder).not.toHaveBeenCalled();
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

	it('shows "already here" as a grey row without Undo, and stores nothing', async () => {
		const { task, store } = await ready();
		outcomes.push({ kind: 'noop', label: 'already here', name: 'Drill', photoId: null });
		await task.handleCode(code('drill'));
		await task.whenIdle();
		expect(task.visitRows[0]).toMatchObject({
			status: 'noop',
			label: 'already here',
			canUndo: false,
		});
		expect(store.moveLog).toHaveLength(0);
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
