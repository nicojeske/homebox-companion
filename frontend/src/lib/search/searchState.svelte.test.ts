import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('$app/navigation', () => ({ goto: vi.fn() }));

import type { SearchRequest } from '$lib/api/search';
import type { SearchHit, SearchIndexStatus, SearchResponse } from '$lib/types';
import {
	DEBOUNCE_MS,
	MAX_REFRESH_POLLS,
	PAGE_SIZE,
	POLL_MS,
	SEARCH_FAILED,
	SearchState,
} from './searchState.svelte';

const READY: SearchIndexStatus = {
	building: false,
	refreshing: false,
	indexed: 120,
	total: 120,
	updated_at: '2026-12-21T10:00:00Z',
};

const hit = (id: string, name = `Item ${id}`): SearchHit => ({
	id,
	name,
	assetId: null,
	quantity: 1,
	thumbnailId: null,
	path: [],
	tags: [],
	state: { status: 'home', loan: null },
	createdAt: '2026-12-01T00:00:00Z',
	updatedAt: '2026-12-01T00:00:00Z',
	matchField: null,
	matchLabel: null,
	snippet: [],
});

const hits = (from: number, n: number) => Array.from({ length: n }, (_, i) => hit(`i${from + i}`));

function answer(over: Partial<SearchResponse> = {}): SearchResponse {
	return {
		hits: [],
		total: 0,
		offset: 0,
		limit: PAGE_SIZE,
		status: READY,
		did_you_mean: null,
		...over,
	};
}

/** A Search wired to a fake API and address bar: navigating opens the new URL, like the route. */
function setup() {
	const query = vi.fn<(req: SearchRequest, signal: AbortSignal) => Promise<SearchResponse>>();
	const refresh = vi.fn<() => Promise<SearchIndexStatus>>();
	const status = vi.fn<() => Promise<SearchIndexStatus>>();
	const urls: string[] = [];
	const state: SearchState = new SearchState({
		query,
		refresh,
		status,
		navigate: (href) => {
			urls.push(href);
			state.open(new URL(href, 'http://app.test'));
		},
	});
	const open = (qs = '') => state.open(new URLSearchParams(qs));
	return { state, query, refresh, status, urls, open };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('Search state: the URL drives the search', () => {
	it('runs the search the URL names, with its filters', async () => {
		const { state, query, open } = setup();
		query.mockResolvedValue(answer({ hits: [hit('drill', 'Drill')], total: 1 }));

		open('q=drill&tags=t1,t2&tag_mode=any&loc=l1&state=lent');
		await vi.runAllTimersAsync();

		expect(query).toHaveBeenCalledWith(
			{
				q: 'drill',
				tags: ['t1', 't2'],
				tagMode: 'any',
				location: 'l1',
				state: 'lent',
				offset: 0,
				limit: PAGE_SIZE,
			},
			expect.any(AbortSignal)
		);
		expect(state.text).toBe('drill');
		expect(state.hits.map((h) => h.name)).toEqual(['Drill']);
		expect(state.settled).toBe(true);
	});

	it('an empty query asks for Recently added', async () => {
		const { query, open } = setup();
		query.mockResolvedValue(answer());
		open('');
		await vi.runAllTimersAsync();
		expect(query.mock.calls[0][0].q).toBe('');
	});

	it('typing shows at once and puts the query in the URL after 200 ms', async () => {
		const { state, query, urls, open } = setup();
		query.mockResolvedValue(answer());
		open('');
		await vi.runAllTimersAsync();
		query.mockClear();

		state.type('d');
		state.type('dr');
		state.type('dril');
		expect(state.text).toBe('dril');
		await vi.advanceTimersByTimeAsync(DEBOUNCE_MS - 1);
		expect(query).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(1);

		expect(urls).toEqual(['/search?q=dril']);
		expect(query).toHaveBeenCalledTimes(1);
		expect(query.mock.calls[0][0].q).toBe('dril');
	});

	it('keeps a trailing space while typing (the URL holds the trimmed query)', async () => {
		const { state, query, open } = setup();
		query.mockResolvedValue(answer());
		open('');
		state.type('drill ');
		await vi.runAllTimersAsync();
		expect(state.text).toBe('drill ');
	});

	it('never lets an older answer replace a newer one', async () => {
		const { state, query, open } = setup();
		let first!: (r: SearchResponse) => void;
		query
			.mockImplementationOnce(() => new Promise((resolve) => (first = resolve)))
			.mockResolvedValueOnce(answer({ hits: [hit('new', 'Drill')], total: 1 }));

		open('q=dr');
		open('q=drill');
		await vi.runAllTimersAsync();
		first(answer({ hits: [hit('old', 'Dryer')], total: 1 }));
		await vi.runAllTimersAsync();

		expect(state.hits.map((h) => h.name)).toEqual(['Drill']);
	});

	it('keeps the rows on screen while the next search loads', async () => {
		const { state, query, open } = setup();
		query.mockResolvedValueOnce(answer({ hits: [hit('a')], total: 1 }));
		open('q=a');
		await vi.runAllTimersAsync();

		query.mockImplementationOnce(() => new Promise(() => {}));
		open('q=ab');
		expect(state.loading).toBe(true);
		expect(state.settled).toBe(false);
		expect(state.hits.map((h) => h.id)).toEqual(['a']);
	});

	it('says so when the search fails', async () => {
		const { state, query, open } = setup();
		query.mockRejectedValue(new Error('offline'));
		open('q=drill');
		await vi.runAllTimersAsync();
		expect(state.error).toBe(SEARCH_FAILED);
		expect(state.hits).toEqual([]);
	});
});

describe('Search state: actions', () => {
	it('Did you mean runs the corrected query', async () => {
		const { state, query, urls, open } = setup();
		query.mockResolvedValueOnce(answer({ did_you_mean: 'drill' }));
		open('q=dril');
		await vi.runAllTimersAsync();
		expect(state.didYouMean).toBe('drill');

		query.mockResolvedValueOnce(answer({ hits: [hit('d', 'Drill')], total: 1 }));
		state.acceptSuggestion();
		await vi.runAllTimersAsync();

		expect(urls).toEqual(['/search?q=drill']);
		expect(state.text).toBe('drill');
		expect(state.didYouMean).toBeNull();
	});

	it('Enter searches at once; clearing keeps the filters', async () => {
		const { state, query, urls, open } = setup();
		query.mockResolvedValue(answer());
		open('loc=l1');
		state.type('drill');
		state.submit();
		expect(urls).toEqual(['/search?q=drill&loc=l1']);
		state.clear();
		expect(urls.at(-1)).toBe('/search?loc=l1');
		expect(state.text).toBe('');
		await vi.runAllTimersAsync();
	});

	it('setting a filter keeps the query', async () => {
		const { state, query, urls, open } = setup();
		query.mockResolvedValue(answer());
		open('q=drill');
		state.setFilters({ state: 'gone' });
		expect(urls).toEqual(['/search?q=drill&state=gone']);
		await vi.runAllTimersAsync();
	});

	it('opens a Place: its Location becomes the filter, the query is cleared, other filters stay', async () => {
		const { state, query, urls, open } = setup();
		query.mockResolvedValue(answer());
		open('q=garage&state=lent');
		state.openPlace('loc-1');
		expect(urls).toEqual(['/search?loc=loc-1&state=lent']);
		await vi.runAllTimersAsync();
	});
});

describe('Search state: paging', () => {
	it('loads the next 50 rows and appends them', async () => {
		const { state, query, open } = setup();
		query.mockResolvedValueOnce(answer({ hits: hits(0, 50), total: 120 }));
		open('');
		await vi.runAllTimersAsync();
		expect(state.hasMore).toBe(true);

		query.mockResolvedValueOnce(answer({ hits: hits(50, 50), total: 120, offset: 50 }));
		await state.loadMore();

		expect(query.mock.calls[1][0]).toMatchObject({ offset: 50, limit: 50 });
		expect(state.hits).toHaveLength(100);
		expect(state.hits[99].id).toBe('i99');
	});

	it('Back to the same search keeps the rows and asks again for as many as are loaded', async () => {
		const { state, query, open } = setup();
		query.mockResolvedValueOnce(answer({ hits: hits(0, 50), total: 120 }));
		open('q=item');
		await vi.runAllTimersAsync();
		query.mockResolvedValueOnce(answer({ hits: hits(50, 50), total: 120, offset: 50 }));
		await state.loadMore();
		state.close();

		let answerBack!: (r: SearchResponse) => void;
		query.mockImplementationOnce(() => new Promise((resolve) => (answerBack = resolve)));
		open('q=item');

		expect(state.loading).toBe(false);
		expect(state.hits).toHaveLength(100);
		expect(query.mock.calls[2][0]).toMatchObject({ offset: 0, limit: 100 });
		const renamed = hits(0, 100);
		renamed[0] = hit('i0', 'Renamed in the companion');
		answerBack(answer({ hits: renamed, total: 120 }));
		await vi.runAllTimersAsync();
		expect(state.hits[0].name).toBe('Renamed in the companion');
	});
});

describe('Search state: the index', () => {
	it('reruns the search every second while the index builds, and stops when it is done', async () => {
		const { state, query, open } = setup();
		const building = { ...READY, building: true, indexed: 320, total: 850 };
		query
			.mockResolvedValueOnce(answer({ hits: hits(0, 3), total: 3, status: building }))
			.mockResolvedValueOnce(answer({ hits: hits(0, 9), total: 9, status: building }))
			.mockResolvedValue(answer({ hits: hits(0, 12), total: 12 }));

		open('');
		await vi.advanceTimersByTimeAsync(0);
		expect(state.status?.indexed).toBe(320);
		await vi.advanceTimersByTimeAsync(POLL_MS);
		expect(state.hits).toHaveLength(9);
		await vi.advanceTimersByTimeAsync(POLL_MS);
		expect(state.hits).toHaveLength(12);
		await vi.advanceTimersByTimeAsync(POLL_MS * 5);
		expect(query).toHaveBeenCalledTimes(3);
	});

	it('stops polling when Search closes', async () => {
		const { state, query, open } = setup();
		query.mockResolvedValue(answer({ status: { ...READY, building: true } }));
		open('');
		await vi.advanceTimersByTimeAsync(0);
		state.close();
		await vi.advanceTimersByTimeAsync(POLL_MS * 5);
		expect(query).toHaveBeenCalledTimes(1);
	});

	it('refresh refreshes the index and reruns the search until the refresh is done', async () => {
		const { state, query, refresh, open } = setup();
		query.mockResolvedValueOnce(answer({ hits: [hit('a', 'Old name')], total: 1 }));
		open('');
		await vi.runAllTimersAsync();

		refresh.mockResolvedValue({ ...READY, refreshing: true });
		query
			.mockResolvedValueOnce(
				answer({ hits: [hit('a', 'Old name')], total: 1, status: { ...READY, refreshing: true } })
			)
			.mockResolvedValueOnce(answer({ hits: [hit('a', 'Edited in Homebox')], total: 1 }));

		const done = state.refresh();
		expect(state.refreshing).toBe(true);
		await vi.runAllTimersAsync();
		await done;

		expect(refresh).toHaveBeenCalledTimes(1);
		expect(state.hits[0].name).toBe('Edited in Homebox');
		expect(state.refreshing).toBe(false);
	});

	it('refresh with Search closed follows the refresh to its end through the status alone (the app opening)', async () => {
		const { state, query, refresh, status } = setup();
		refresh.mockResolvedValue({ ...READY, refreshing: true });
		status
			.mockResolvedValueOnce({ ...READY, refreshing: true })
			.mockResolvedValueOnce({ ...READY, updated_at: '2026-12-21T10:05:00Z' });

		const done = state.refresh();
		await vi.runAllTimersAsync();
		await done;

		expect(refresh).toHaveBeenCalledTimes(1);
		expect(status).toHaveBeenCalledTimes(2);
		expect(query).not.toHaveBeenCalled();
		// The finished refresh's time: what the layout re-reads the counts on.
		expect(state.status?.updated_at).toBe('2026-12-21T10:05:00Z');
		expect(state.refreshing).toBe(false);
	});

	it('refresh follows a long first build past the poll cap (a refresh that is only reading stops at it)', async () => {
		const { state, refresh, status } = setup();
		const building = { ...READY, building: true, refreshing: false, updated_at: null };
		refresh.mockResolvedValue({ ...building, indexed: 0 });
		for (let i = 1; i <= MAX_REFRESH_POLLS + 10; i++)
			status.mockResolvedValueOnce({ ...building, indexed: i });
		status.mockResolvedValueOnce({ ...READY });

		const done = state.refresh();
		await vi.runAllTimersAsync();
		await done;

		expect(status).toHaveBeenCalledTimes(MAX_REFRESH_POLLS + 11);
		expect(state.status).toEqual(READY);
	});

	it('refresh follows a first build to its end with Search closed', async () => {
		const { state, refresh, status } = setup();
		const building = { ...READY, building: true, refreshing: true, updated_at: null };
		refresh.mockResolvedValue({ ...building, indexed: 0 });
		status.mockResolvedValueOnce({ ...building, indexed: 60 }).mockResolvedValueOnce({ ...READY });

		const done = state.refresh();
		await vi.runAllTimersAsync();
		await done;

		expect(status).toHaveBeenCalledTimes(2);
		expect(state.status).toEqual(READY);
	});
});

describe('Search state: an item changed on screen (the desktop detail pane, #101)', () => {
	it('revalidate asks again for the rows shown, keeping them on screen meanwhile', async () => {
		const { state, query, open } = setup();
		query.mockResolvedValueOnce(answer({ hits: hits(0, 50), total: 120 }));
		open('q=item');
		await vi.runAllTimersAsync();

		let answerAgain!: (r: SearchResponse) => void;
		query.mockImplementationOnce(() => new Promise((resolve) => (answerAgain = resolve)));
		state.revalidate();

		expect(state.loading).toBe(false);
		expect(state.hits).toHaveLength(50);
		expect(query.mock.calls[1][0]).toMatchObject({ q: 'item', offset: 0, limit: 50 });
		const renamed = hits(0, 50);
		renamed[3] = hit('i3', 'Renamed in the pane');
		answerAgain(answer({ hits: renamed, total: 120 }));
		await vi.runAllTimersAsync();
		expect(state.hits[3].name).toBe('Renamed in the pane');
	});

	it('revalidate with Search closed does nothing', async () => {
		const { state, query, open } = setup();
		query.mockResolvedValue(answer({ hits: hits(0, 3), total: 3 }));
		open('q=item');
		await vi.runAllTimersAsync();
		state.close();

		state.revalidate();
		expect(query).toHaveBeenCalledTimes(1);
	});
});
