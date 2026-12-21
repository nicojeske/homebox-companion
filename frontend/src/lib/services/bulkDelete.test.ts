import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ del: vi.fn() }));
vi.mock('$lib/api/items', () => ({ items: { delete: mocks.del } }));

import { confirmFor, deleteSpec, performerFor, type BulkTarget } from './bulkActions';

const target = (id: string): BulkTarget => ({ id, name: id, photoId: null });

describe('bulk Delete', () => {
	beforeEach(() => mocks.del.mockReset());

	it('deletes each item through the existing delete call and reports it deleted', async () => {
		mocks.del.mockResolvedValue({ message: 'ok' });

		const outcome = await performerFor(deleteSpec())('i1');

		expect(mocks.del).toHaveBeenCalledWith('i1');
		expect(outcome).toEqual({ kind: 'deleted' });
	});

	it('reports a refused delete as failed with the reason', async () => {
		mocks.del.mockImplementation(() => Promise.reject(new Error('Network down')));

		expect(await performerFor(deleteSpec())('i1')).toEqual({
			kind: 'failed',
			reason: 'Network down',
		});
	});

	it('words the confirmation by the count', () => {
		const c = confirmFor(deleteSpec(), [target('a'), target('b')]);
		expect(c.button).toBe('Delete 2');
	});
});
