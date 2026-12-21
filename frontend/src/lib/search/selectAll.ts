/**
 * Select all on Search (spec #44): every result of the query, from the index, not just the
 * loaded rows. There is no ids endpoint, so it pages through `GET /api/search` at the largest
 * page. Gone items are left out unless the State filter is Gone (they can still be ticked by hand).
 */
import type { SearchRequest } from '$lib/api/search';
import type { SearchHit, SearchResponse } from '$lib/types';
import { toRequest, type SearchParams } from './params';

/** The index's largest page (the server's `MAX_LIMIT`). */
const PAGE = 200;

export async function collectSelectAll(
	params: SearchParams,
	query: (req: SearchRequest) => Promise<SearchResponse>
): Promise<SearchHit[]> {
	const all: SearchHit[] = [];
	let total = Infinity;
	while (all.length < total) {
		const page = await query({ ...toRequest(params), offset: all.length, limit: PAGE });
		if (page.hits.length === 0) break;
		all.push(...page.hits);
		total = page.total;
	}
	return params.state === 'gone' ? all : all.filter((h) => h.state.status !== 'gone');
}
