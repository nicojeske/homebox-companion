/**
 * Search's URL (spec #41, Search screen): the query and filters live in `/search?q=&tags=&tag_mode=
 * &loc=&state=`, so Back, reloads and shared links keep them. Defaults are left out of the URL.
 * `tags` are ids joined by commas.
 */
import type { SearchRequest, StateFilter, TagMode } from '$lib/api/search';

export interface SearchParams {
	q: string;
	tags: string[];
	tagMode: TagMode;
	/** Location id (nested locations included); null for none. */
	loc: string | null;
	state: StateFilter;
}

export const SEARCH_PATH = '/search';

export const EMPTY_PARAMS: SearchParams = Object.freeze({
	q: '',
	tags: [],
	tagMode: 'all',
	loc: null,
	state: 'any',
}) as SearchParams;

/** Read Search's params from a URL's query string; unknown values fall back to the defaults. */
export function parseSearchParams(search: URLSearchParams): SearchParams {
	const tagMode = search.get('tag_mode');
	const state = search.get('state');
	return {
		q: search.get('q') ?? '',
		tags: (search.get('tags') ?? '')
			.split(',')
			.map((t) => t.trim())
			.filter(Boolean),
		tagMode: tagMode === 'any' ? 'any' : 'all',
		loc: search.get('loc') || null,
		state: state === 'lent' || state === 'gone' ? state : 'any',
	};
}

/** The in-app href that opens Search on `params` (`/search` alone for an empty search). */
export function searchHref(params: Partial<SearchParams> = {}): string {
	const p = { ...EMPTY_PARAMS, ...params };
	const out = new URLSearchParams();
	const q = p.q.trim();
	if (q) out.set('q', q);
	if (p.tags.length > 0) out.set('tags', p.tags.join(','));
	if (p.tags.length > 1 && p.tagMode === 'any') out.set('tag_mode', 'any');
	if (p.loc) out.set('loc', p.loc);
	if (p.state !== 'any') out.set('state', p.state);
	const qs = out.toString();
	return qs ? `${SEARCH_PATH}?${qs}` : SEARCH_PATH;
}

/** One string per distinct search (the query trimmed), to tell when results belong to `params`. */
export function searchKey(params: SearchParams): string {
	return searchHref(params);
}

/** Whether any filter (Tags, Location, State) is set. */
export function hasFilters(params: SearchParams): boolean {
	return params.tags.length > 0 || params.loc !== null || params.state !== 'any';
}

/** The API request for `params`. */
export function toRequest(params: SearchParams): SearchRequest {
	return {
		q: params.q,
		tags: params.tags,
		tagMode: params.tagMode,
		location: params.loc,
		state: params.state,
	};
}

/**
 * Where `/browse` goes now (spec #41, Retired): Search with Browse's query and location. `loc`
 * comes from the URL, or from the location a scan stand-in set on Browse before it navigated.
 */
export function browseRedirect(search: URLSearchParams, location: string | null = null): string {
	return searchHref({
		q: search.get('q') ?? '',
		loc: search.get('loc') || search.get('location') || location,
	});
}
