import { describe, expect, it } from 'vitest';
import type { SearchHit } from '$lib/types';
import type { SearchResponse } from '$lib/types';
import { EMPTY_PARAMS } from './params';
import { collectSelectAll } from './selectAll';

const hit = (id: string, gone = false) =>
	({ id, name: id, state: { status: gone ? 'gone' : 'home', loan: null } }) as unknown as SearchHit;

/** A fake index of `all`, paged like GET /api/search. */
function fakeIndex(all: SearchHit[], maxLimit = 200) {
	const calls: { offset: number; limit: number }[] = [];
	const query = async (req: { offset?: number; limit?: number }) => {
		const offset = req.offset ?? 0;
		const limit = Math.min(req.limit ?? 50, maxLimit);
		calls.push({ offset, limit });
		return { hits: all.slice(offset, offset + limit), total: all.length } as SearchResponse;
	};
	return { query, calls };
}

describe('collectSelectAll', () => {
	it('takes every result of the query, not just the loaded rows, 200 a page', async () => {
		const all = Array.from({ length: 450 }, (_, i) => hit(`i${i}`));
		const index = fakeIndex(all);
		const got = await collectSelectAll(EMPTY_PARAMS, index.query);
		expect(got.map((h) => h.id)).toEqual(all.map((h) => h.id));
		expect(index.calls).toEqual([
			{ offset: 0, limit: 200 },
			{ offset: 200, limit: 200 },
			{ offset: 400, limit: 200 },
		]);
	});

	it('leaves gone items out unless the State filter is Gone', async () => {
		const all = [hit('a'), hit('b', true), hit('c')];
		expect((await collectSelectAll(EMPTY_PARAMS, fakeIndex(all).query)).map((h) => h.id)).toEqual([
			'a',
			'c',
		]);
		const goneOnly = await collectSelectAll(
			{ ...EMPTY_PARAMS, state: 'gone' },
			fakeIndex(all).query
		);
		expect(goneOnly.map((h) => h.id)).toEqual(['a', 'b', 'c']);
	});

	it('asks with the query and filters it was given', async () => {
		const seen: unknown[] = [];
		await collectSelectAll({ ...EMPTY_PARAMS, q: 'cable', loc: 'L1' }, async (req) => {
			seen.push(req);
			return { hits: [], total: 0 } as unknown as SearchResponse;
		});
		expect(seen[0]).toMatchObject({ q: 'cable', location: 'L1' });
	});

	it('stops on an empty page even if the total says more', async () => {
		let n = 0;
		const got = await collectSelectAll(EMPTY_PARAMS, async () => {
			n++;
			return { hits: n === 1 ? [hit('a')] : [], total: 99 } as unknown as SearchResponse;
		});
		expect(got).toHaveLength(1);
	});
});
