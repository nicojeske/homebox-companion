import { describe, expect, it } from 'vitest';
import type { ProblemRow } from '$lib/api/cleanup';
import type { QueueEntry, QueueScope } from '$lib/cleanup/queue';
import { OneAtATime, type OneAtATimeDeps } from './oneAtATime.svelte';

const row = (itemId: string): ProblemRow => ({
	kind: 'not_tagged',
	itemId,
	name: itemId,
	imageId: null,
	assetId: '',
	path: ['Kitchen'],
	room: { id: 'k', name: 'Kitchen' },
	reason: null,
	reasonKind: null,
	sharedWith: 0,
});

function setup(open: Set<string> = new Set(['a', 'b', 'c', 'd'])) {
	const loaded: QueueScope[] = [];
	const deps: OneAtATimeDeps = {
		rows: async (_problem, scope) => {
			loaded.push({ kinds: [], room: null, in: scope });
			return ['a', 'b', 'c', 'd'].map(row);
		},
		groups: async () => [],
		stillOpen: async (entry: QueueEntry) => open.has(entry.itemId ?? ''),
	};
	return { q: new OneAtATime(deps), open, loaded };
}
const scope: QueueScope = { kinds: ['notTagged'], room: null, in: null };
const at = (q: OneAtATime) => q.current?.itemId;

describe('OneAtATime', () => {
	it('starts at the first of the queue, "1 of n"', async () => {
		const { q } = setup();
		await q.start(scope);
		expect(q.status).toBe('ready');
		expect([q.number, q.total, at(q)]).toEqual([1, 4, 'a']);
	});

	it('skip counts, back steps without changing anything, and the end says done with the skipped count', async () => {
		const { q } = setup();
		await q.start(scope);
		await q.skip();
		expect(at(q)).toBe('b');
		await q.back();
		expect(at(q)).toBe('a');
		expect(q.skipped).toBe(1);
		await q.skip();
		await q.advance(); // b fixed
		await q.skip();
		await q.skip();
		expect(q.finished).toBe(true);
		expect(q.skipped).toBe(3);
		expect(q.current).toBeUndefined();
	});

	it('fixing a skipped one when coming back takes it off the skipped count', async () => {
		const { q } = setup();
		await q.start(scope);
		await q.skip();
		await q.back();
		await q.advance();
		expect(q.skipped).toBe(0);
	});

	it('drops an item fixed elsewhere when reached, going forward and back', async () => {
		const { q, open } = setup();
		await q.start(scope);
		open.delete('b');
		await q.skip();
		expect(at(q)).toBe('c');
		open.delete('a');
		await q.back(); // b is gone, a is gone: nowhere to go back to
		expect(at(q)).toBe('c');
	});

	it('afterChange moves on when the current one is no longer a problem', async () => {
		const { q, open } = setup();
		await q.start(scope);
		await q.afterChange();
		expect(at(q)).toBe('a');
		open.delete('a');
		await q.afterChange();
		expect(at(q)).toBe('b');
		expect(q.skipped).toBe(0);
	});

	it('reports a failed read', async () => {
		const q = new OneAtATime({
			rows: async () => {
				throw new Error('down');
			},
			groups: async () => [],
			stillOpen: async () => true,
		});
		await q.start(scope);
		expect(q.status).toBe('error');
	});
});
