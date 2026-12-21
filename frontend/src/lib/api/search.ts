/**
 * Search API (spec #41): the companion's own index of every item. `query` answers a page of
 * hits for the query and filters; `refresh` starts a refresh of the index (it does not wait).
 */

import { request } from './client';
import { localDate } from '../utils/itemState';
import type { SearchCounts, SearchIndexStatus, SearchResponse } from '../types';

export type TagMode = 'all' | 'any';
export type StateFilter = 'any' | 'lent' | 'gone';

/** What to search for: the query and the filters. Empty / default values are left out. */
export interface SearchRequest {
	q?: string;
	/** Tag ids. */
	tags?: readonly string[];
	tagMode?: TagMode;
	/** Location id; nested locations are included. */
	location?: string | null;
	state?: StateFilter;
	offset?: number;
	limit?: number;
}

/** The query string for GET /api/search (tags repeat: `tags=a&tags=b`). */
export function searchQueryString(req: SearchRequest): string {
	const params = new URLSearchParams();
	const q = req.q?.trim();
	if (q) params.set('q', q);
	for (const tag of req.tags ?? []) params.append('tags', tag);
	if (req.tagMode && req.tagMode !== 'all') params.set('tag_mode', req.tagMode);
	if (req.location) params.set('location', req.location);
	if (req.state && req.state !== 'any') params.set('state', req.state);
	if (req.offset) params.set('offset', String(req.offset));
	if (req.limit !== undefined) params.set('limit', String(req.limit));
	const qs = params.toString();
	return qs ? `?${qs}` : '';
}

export const search = {
	query: (req: SearchRequest, signal?: AbortSignal): Promise<SearchResponse> =>
		request<SearchResponse>(`/search${searchQueryString(req)}`, { signal }),

	/** Lent out, overdue and gone counts for the nav and Home, overdue judged by this device's date. */
	counts: (signal?: AbortSignal): Promise<SearchCounts> =>
		request<SearchCounts>(`/search/counts?today=${localDate()}`, { signal }),

	/** Start a refresh (or join the running one); answers with the index status at once. */
	refresh: (): Promise<SearchIndexStatus> =>
		request<SearchIndexStatus>('/search/refresh', { method: 'POST' }),
};
