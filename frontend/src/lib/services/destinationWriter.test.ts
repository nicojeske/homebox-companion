import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	get: vi.fn(),
	move: vi.fn(),
	lend: vi.fn(),
	returned: vi.fn(),
	gone: vi.fn(),
	notGone: vi.fn(),
}));
vi.mock('$lib/api/items', () => ({ items: mocks }));

import { ApiError } from '$lib/api/client';
import type { ItemState } from '$lib/types';
import { fileUnder, type Destination } from './destinationWriter';

const HOME: ItemState = { status: 'home', loan: null };
const lent = (lentTo: string): ItemState => ({
	status: 'lent',
	loan: {
		lentTo,
		lentSince: '2026-01-01',
		dueBack: null,
		overdue: false,
		dueToday: false,
		daysOverdue: 0,
	},
});
const GONE: ItemState = {
	status: 'gone',
	loan: null,
	gone: { reason: 'Sold', date: '2026-01-01' },
};

const snapshot = { before: { fields: {}, entity: {} }, after: { fields: {}, entity: {} } };
const answer = (message = 'ok') => ({ message, undo: snapshot, state: HOME });

function itemIs(state: ItemState, parentId = 'loc-a') {
	mocks.get.mockResolvedValue({
		id: 'item-1',
		name: 'Drill',
		thumbnailId: 'thumb-1',
		state,
		parent: { id: parentId, name: 'Shed', isLocation: true },
	});
}

const garage: Destination = { kind: 'location', id: 'loc-b', name: 'Garage' };
const lendTo = (borrower: string, dueBack?: string): Destination => ({
	kind: 'lend',
	borrower,
	dueBack,
});
const gone = (reason: 'Sold' | 'Lost' = 'Sold'): Destination => ({ kind: 'gone', reason });

beforeEach(() => {
	Object.values(mocks).forEach((m) => m.mockReset());
	for (const write of [mocks.move, mocks.lend, mocks.returned, mocks.gone, mocks.notGone]) {
		write.mockResolvedValue(answer());
	}
});

const writes = () =>
	[mocks.move, mocks.lend, mocks.returned, mocks.gone, mocks.notGone].flatMap((m) => m.mock.calls);

describe('Destination: a location', () => {
	it('moves an item at home', async () => {
		itemIs(HOME);
		const outcome = await fileUnder('item-1', garage);

		expect(mocks.move).toHaveBeenCalledWith('item-1', 'loc-b');
		expect(outcome).toEqual({
			kind: 'done',
			label: 'moved',
			highlight: false,
			snapshot,
			state: HOME,
			name: 'Drill',
			photoId: 'thumb-1',
			origin: 'Shed',
		});
	});

	it('carries where the item came from and what went along inside it', async () => {
		itemIs(HOME);
		mocks.move.mockResolvedValue({ ...answer(), inside: 6 });
		expect(await fileUnder('item-1', garage)).toMatchObject({ origin: 'Shed', inside: 6 });
	});

	it('has no origin for an item that keeps its place, or had none', async () => {
		itemIs(lent('Jonas'), 'loc-b');
		expect(await fileUnder('item-1', garage)).toHaveProperty('origin', undefined);
		itemIs(HOME);
		expect(await fileUnder('item-1', lendTo('Ben'))).toHaveProperty('origin', undefined);
		mocks.get.mockResolvedValue({ id: 'item-1', name: 'Drill', state: HOME, parent: null });
		expect(await fileUnder('item-1', garage)).toHaveProperty('origin', undefined);
	});

	it('ends a loan when it moves a lent item', async () => {
		itemIs(lent('Jonas'));
		const outcome = await fileUnder('item-1', garage);

		expect(outcome).toMatchObject({
			kind: 'done',
			label: 'returned from Jonas and moved',
			highlight: true,
		});
		expect(mocks.move).toHaveBeenCalledTimes(1);
	});

	it('brings a gone item back and moves it', async () => {
		itemIs(GONE);
		expect(await fileUnder('item-1', garage)).toMatchObject({
			kind: 'done',
			label: 'back and moved',
		});
	});

	it('a lent item moved to the place it is in just returns', async () => {
		itemIs(lent('Jonas'), 'loc-b');
		expect(await fileUnder('item-1', garage)).toMatchObject({
			kind: 'done',
			label: 'returned from Jonas',
		});
	});

	it('a gone item moved to the place it is in just comes back', async () => {
		itemIs(GONE, 'loc-b');
		expect(await fileUnder('item-1', garage)).toMatchObject({ kind: 'done', label: 'back' });
	});

	it('is a no-op for an item already in that location', async () => {
		itemIs(HOME, 'loc-b');
		expect(await fileUnder('item-1', garage)).toEqual({
			kind: 'noop',
			label: 'already here',
			name: 'Drill',
			photoId: 'thumb-1',
		});
		expect(writes()).toEqual([]);
	});
});

describe('Destination: Lend to a Borrower', () => {
	it('lends an item at home, with the due date', async () => {
		itemIs(HOME);
		const outcome = await fileUnder('item-1', lendTo('Ben', '2026-12-01'));

		expect(mocks.lend).toHaveBeenCalledWith('item-1', { borrower: 'Ben', dueBack: '2026-12-01' });
		expect(outcome).toMatchObject({ kind: 'done', label: 'lent', highlight: false });
	});

	it('sends no due date when there is none', async () => {
		itemIs(HOME);
		await fileUnder('item-1', lendTo('Ben'));
		expect(mocks.lend).toHaveBeenCalledWith('item-1', { borrower: 'Ben' });
	});

	it('switches a loan from another Borrower', async () => {
		itemIs(lent('Anna'));
		expect(await fileUnder('item-1', lendTo('Ben'))).toMatchObject({
			kind: 'done',
			label: 'switched from Anna',
		});
	});

	it('brings a gone item back and lends it', async () => {
		itemIs(GONE);
		expect(await fileUnder('item-1', lendTo('Ben'))).toMatchObject({
			kind: 'done',
			label: 'back and lent to Ben',
		});
	});

	it('is a no-op for an item already lent to that Borrower, spelling and due date aside', async () => {
		itemIs(lent('ben'));
		expect(await fileUnder('item-1', lendTo('  Ben ', '2026-12-01'))).toMatchObject({
			kind: 'noop',
			label: 'already lent to Ben',
		});
		expect(writes()).toEqual([]);
	});
});

describe('Destination: Gone for a reason', () => {
	it('marks an item at home gone', async () => {
		itemIs(HOME);
		const outcome = await fileUnder('item-1', gone('Lost'));

		expect(mocks.gone).toHaveBeenCalledWith('item-1', { reason: 'Lost' });
		expect(outcome).toMatchObject({ kind: 'done', label: 'lost', highlight: false });
	});

	it('writes the whole Gone sheet (date, buyer, note) when the destination carries it', async () => {
		itemIs(HOME);
		const input = {
			reason: 'Given away' as const,
			date: '2026-02-03',
			recipient: 'Ben',
			note: 'x',
		};
		await fileUnder('item-1', { kind: 'gone', reason: 'Given away', input });

		expect(mocks.gone).toHaveBeenCalledWith('item-1', input);
	});

	it('ends a loan first', async () => {
		itemIs(lent('Jonas'));
		expect(await fileUnder('item-1', gone())).toMatchObject({
			kind: 'done',
			label: 'loan to Jonas ended',
			highlight: true,
		});
		expect(mocks.gone).toHaveBeenCalledTimes(1);
		expect(mocks.returned).not.toHaveBeenCalled();
	});

	it('is a no-op for an item already gone', async () => {
		itemIs(GONE);
		expect(await fileUnder('item-1', gone())).toMatchObject({
			kind: 'noop',
			label: 'already gone',
		});
		expect(writes()).toEqual([]);
	});
});

describe('bulk Returned and Not gone after all', () => {
	it('Returned ends the loan', async () => {
		itemIs(lent('Jonas'));
		expect(await fileUnder('item-1', { kind: 'returned' })).toMatchObject({
			kind: 'done',
			label: 'returned from Jonas',
		});
		expect(mocks.returned).toHaveBeenCalledWith('item-1');
	});

	it.each([HOME, GONE])('Returned is a no-op when the item is not lent (%o)', async (state) => {
		itemIs(state);
		expect(await fileUnder('item-1', { kind: 'returned' })).toMatchObject({
			kind: 'noop',
			label: 'not lent',
		});
		expect(writes()).toEqual([]);
	});

	it('Not gone after all brings a gone item back', async () => {
		itemIs(GONE);
		expect(await fileUnder('item-1', { kind: 'notGone' })).toMatchObject({
			kind: 'done',
			label: 'back',
		});
		expect(mocks.notGone).toHaveBeenCalledWith('item-1');
	});

	it.each([HOME, lent('Jonas')])(
		'Not gone after all is a no-op when not gone (%o)',
		async (state) => {
			itemIs(state);
			expect(await fileUnder('item-1', { kind: 'notGone' })).toMatchObject({
				kind: 'noop',
				label: 'not gone',
			});
			expect(writes()).toEqual([]);
		}
	);
});

describe('failures', () => {
	it('fails with the reason when the item cannot be read, and writes nothing', async () => {
		mocks.get.mockRejectedValue(new ApiError(404, 'Item not found'));
		expect(await fileUnder('item-1', garage)).toEqual({ kind: 'failed', reason: 'Item not found' });
		expect(writes()).toEqual([]);
	});

	it('fails with the server reason when the write is refused', async () => {
		itemIs(HOME);
		mocks.move.mockRejectedValue(new ApiError(422, 'That is not a location'));
		expect(await fileUnder('item-1', garage)).toEqual({
			kind: 'failed',
			reason: 'That is not a location',
			// A 422 cannot work on a second try.
			final: true,
		});
	});

	it('a 409 raced in from the server is a no-op, not a failure', async () => {
		itemIs(HOME);
		mocks.move.mockRejectedValue(new ApiError(409, 'Drill is already in Garage'));
		expect(await fileUnder('item-1', garage)).toMatchObject({
			kind: 'noop',
			label: 'already here',
		});
	});
});
