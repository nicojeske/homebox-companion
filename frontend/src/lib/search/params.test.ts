import { describe, expect, it } from 'vitest';
import {
	browseRedirect,
	EMPTY_PARAMS,
	hasFilters,
	parseSearchParams,
	searchHref,
	toRequest,
} from './params';

const parse = (qs: string) => parseSearchParams(new URLSearchParams(qs));

describe('Search URL params', () => {
	it('reads the query and every filter', () => {
		expect(parse('q=drill&tags=t1,t2&tag_mode=any&loc=l1&state=lent')).toEqual({
			q: 'drill',
			tags: ['t1', 't2'],
			tagMode: 'any',
			loc: 'l1',
			state: 'lent',
		});
	});

	it('falls back to the defaults for missing or unknown values', () => {
		expect(parse('')).toEqual(EMPTY_PARAMS);
		expect(parse('tag_mode=some&state=lost&tags=,')).toEqual(EMPTY_PARAMS);
	});

	it('writes only what differs from the defaults', () => {
		expect(searchHref()).toBe('/search');
		expect(searchHref({ q: '  cable box ' })).toBe('/search?q=cable+box');
		expect(searchHref({ q: 'a&b', state: 'gone' })).toBe('/search?q=a%26b&state=gone');
		expect(searchHref({ tags: ['t1'], tagMode: 'any' })).toBe('/search?tags=t1');
		expect(searchHref({ tags: ['t1', 't2'], tagMode: 'any', loc: 'l1' })).toBe(
			'/search?tags=t1%2Ct2&tag_mode=any&loc=l1'
		);
	});

	it('round-trips through the URL', () => {
		const params = { q: 'drill', tags: ['t1', 't2'], tagMode: 'any', loc: 'l1', state: 'gone' };
		const href = searchHref(params as never);
		expect(parse(href.split('?')[1])).toEqual(params);
	});

	it('knows when a filter is set', () => {
		expect(hasFilters(EMPTY_PARAMS)).toBe(false);
		expect(hasFilters({ ...EMPTY_PARAMS, q: 'drill' })).toBe(false);
		expect(hasFilters({ ...EMPTY_PARAMS, loc: 'l1' })).toBe(true);
		expect(hasFilters({ ...EMPTY_PARAMS, state: 'lent' })).toBe(true);
	});

	it('turns params into the API request', () => {
		expect(toRequest(parse('q=drill&loc=l1'))).toEqual({
			q: 'drill',
			tags: [],
			tagMode: 'all',
			location: 'l1',
			state: 'any',
		});
	});
});

describe('/browse redirect', () => {
	it('carries the query and location to Search', () => {
		expect(browseRedirect(new URLSearchParams('q=drill'))).toBe('/search?q=drill');
		expect(browseRedirect(new URLSearchParams('q=drill&loc=l1'))).toBe('/search?q=drill&loc=l1');
		expect(browseRedirect(new URLSearchParams(''))).toBe('/search');
	});

	it('takes the location a scan stand-in set on Browse when the URL has none', () => {
		expect(browseRedirect(new URLSearchParams(''), 'l9')).toBe('/search?loc=l9');
		expect(browseRedirect(new URLSearchParams('loc=l1'), 'l9')).toBe('/search?loc=l1');
	});
});
