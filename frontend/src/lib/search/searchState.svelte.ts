/**
 * Search's state (spec #41, Search screen): the one owner of what Search shows. Pages and the
 * Search components read it and call its methods; they never write it.
 *
 * The URL is the source of truth for the query and filters (`./params`). Typing updates the field
 * at once and, after a 200 ms debounce, the URL (without a history entry); the route hands every
 * URL it lands on to `open`, which runs the search. So Back, reloads and shared links all go the
 * same way.
 *
 * - Results keep showing while the next ones load, and a stale answer never replaces a newer one.
 * - `open` on the search already shown (Back from an item page) keeps the rows on screen, so the
 *   scroll position comes back, and re-asks for them so an edit made meanwhile shows.
 * - 50 rows a page; `loadMore` appends the next 50.
 * - While the index builds, the search reruns every second ("Indexing 320 of 850 items…").
 * - `refresh` (pull-to-refresh, the refresh icon, the app opening) refreshes the index and follows
 *   it to its end: while Search is open it reruns the search, otherwise it reads the index status,
 *   so `status.updated_at` moves when the refresh is done (the layout re-reads the counts then).
 */
import { goto } from '$app/navigation';
import { search as searchApi, type SearchRequest } from '$lib/api/search';
import { resolveNavHref } from '$lib/navigation/config';
import type { SearchHit, SearchIndexStatus, SearchPlace, SearchResponse } from '$lib/types';
import { createLogger } from '$lib/utils/logger';
import {
	EMPTY_PARAMS,
	parseSearchParams,
	SEARCH_PATH,
	searchHref,
	searchKey,
	toRequest,
} from './params';
import type { SearchParams } from './params';

const log = createLogger({ prefix: 'Search' });

/** Rows per page. */
export const PAGE_SIZE = 50;
/** Wait after the last keystroke before searching. */
export const DEBOUNCE_MS = 200;
/** The most rows one request may ask for (the server's limit). */
export const MAX_LIMIT = 200;
/** How often the search reruns while the index builds or refreshes. */
export const POLL_MS = 1000;
/** Give up waiting for a refresh after this many polls (a first build is waited for to its end). */
export const MAX_REFRESH_POLLS = 60;

export const SEARCH_FAILED = 'Could not search. Check the connection and try again.';

/** What the service needs from outside: the API and the address bar. Injectable for tests. */
export interface SearchDeps {
	query(req: SearchRequest, signal: AbortSignal): Promise<SearchResponse>;
	refresh(): Promise<SearchIndexStatus>;
	/** The index status, for following a refresh while Search is closed. */
	status(): Promise<SearchIndexStatus>;
	/** Show `href` in the address bar without a history entry; the route then calls `open`. */
	navigate(href: string): void;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export class SearchState {
	private _params = $state<SearchParams>(EMPTY_PARAMS);
	private _text = $state('');
	private _hits = $state<SearchHit[]>([]);
	private _total = $state(0);
	private _places = $state<SearchPlace[]>([]);
	private _maybeMeant = $state<SearchHit[]>([]);
	private _didYouMean = $state<string | null>(null);
	private _status = $state<SearchIndexStatus | null>(null);
	private _loading = $state(false);
	private _loadingMore = $state(false);
	private _refreshing = $state(false);
	private _error = $state<string | null>(null);
	/** The search the rows on screen answer (`searchKey`); null before the first answer. */
	private _shownKey = $state<string | null>(null);

	private _token = 0;
	private _abort: AbortController | null = null;
	private _debounce: ReturnType<typeof setTimeout> | null = null;
	private _poll: ReturnType<typeof setTimeout> | null = null;
	private _active = false;

	constructor(private readonly deps: SearchDeps) {}

	// =========================================================================
	// READ
	// =========================================================================

	/** The query and filters in the URL. */
	get params(): SearchParams {
		return this._params;
	}

	/** The field's text: runs ahead of `params.q` while the debounce waits. */
	get text(): string {
		return this._text;
	}

	get hits(): SearchHit[] {
		return this._hits;
	}

	/** Hits across every page. */
	get total(): number {
		return this._total;
	}

	get places(): SearchPlace[] {
		return this._places;
	}

	get maybeMeant(): SearchHit[] {
		return this._maybeMeant;
	}

	/** The query with misspelt words corrected; null when none. */
	get didYouMean(): string | null {
		return this._didYouMean;
	}

	/** The index status from the last answer; null before it. */
	get status(): SearchIndexStatus | null {
		return this._status;
	}

	/** A new search is on its way (the rows on screen, if any, answer the one before). */
	get loading(): boolean {
		return this._loading;
	}

	get loadingMore(): boolean {
		return this._loadingMore;
	}

	/** A refresh of the index runs (pull-to-refresh, the refresh icon). */
	get refreshing(): boolean {
		return this._refreshing;
	}

	get error(): string | null {
		return this._error;
	}

	/** Rows answering the current params are on screen. */
	get settled(): boolean {
		return this._shownKey === searchKey(this._params) && !this._loading;
	}

	get hasMore(): boolean {
		return this._hits.length < this._total;
	}

	/** Search with the query and filters on screen, for a link back to it. */
	get href(): string {
		return searchHref(this._params);
	}

	// =========================================================================
	// THE ROUTE
	// =========================================================================

	/** Search opened on `url`, or its URL changed: run the search it names. */
	open(url: URL | URLSearchParams): void {
		const params = parseSearchParams(url instanceof URL ? url.searchParams : url);
		this._active = true;
		// Keep what is being typed; take the URL's query otherwise (Back, a link, Did you mean).
		if (this._debounce === null && this._text.trim() !== params.q.trim()) this._text = params.q;
		this._params = params;
		void this._run({ revalidate: searchKey(params) === this._shownKey });
	}

	/** Search closed: stop polling and drop a pending keystroke. Results stay for coming back. */
	close(): void {
		this._active = false;
		this._clearDebounce();
		this._clearPoll();
	}

	// =========================================================================
	// ACTIONS
	// =========================================================================

	/** The field changed: show it now, search after the debounce. */
	type(text: string): void {
		this._text = text;
		this._clearDebounce();
		this._debounce = setTimeout(() => {
			this._debounce = null;
			this._go({ ...this._params, q: text });
		}, DEBOUNCE_MS);
	}

	/** Enter: search for the field's text now. */
	submit(): void {
		this._clearDebounce();
		this._go({ ...this._params, q: this._text });
	}

	/** Empty the field (filters stay). */
	clear(): void {
		this._text = '';
		this._clearDebounce();
		this._go({ ...this._params, q: '' });
	}

	/** Run the Did you mean query. */
	acceptSuggestion(): void {
		const q = this._didYouMean;
		if (!q) return;
		this._text = q;
		this._clearDebounce();
		this._go({ ...this._params, q });
	}

	/** Change filters (Tags, Location, State), keeping the query. */
	setFilters(filters: Partial<Omit<SearchParams, 'q'>>): void {
		this._clearDebounce();
		this._go({ ...this._params, q: this._text, ...filters });
	}

	/** A Place was tapped: its Location becomes the filter and the query is cleared. */
	openPlace(locationId: string): void {
		this._text = '';
		this._clearDebounce();
		this._go({ ...this._params, q: '', loc: locationId });
	}

	/** Append the next 50 rows. */
	async loadMore(): Promise<void> {
		if (this._loadingMore || this._loading || !this.hasMore || !this.settled) return;
		const token = this._token;
		this._loadingMore = true;
		try {
			const res = await this.deps.query(
				{ ...toRequest(this._params), offset: this._hits.length, limit: PAGE_SIZE },
				new AbortController().signal
			);
			if (token !== this._token) return;
			// eslint-disable-next-line svelte/prefer-svelte-reactivity -- local variable, not state
			const seen = new Set(this._hits.map((h) => h.id));
			this._hits = [...this._hits, ...res.hits.filter((h) => !seen.has(h.id))];
			this._total = res.total;
			this._status = res.status;
		} catch (error) {
			if (token === this._token) log.warn('Loading more results failed', error);
		} finally {
			if (token === this._token) this._loadingMore = false;
		}
	}

	/**
	 * Refresh the index (edits made directly in Homebox come in) and follow it to its end: while
	 * Search is open the search reruns each second, otherwise the status is read. Resolves when the
	 * refresh is done (pull-to-refresh shows its spinner till then).
	 */
	async refresh(): Promise<void> {
		if (this._refreshing) return;
		this._refreshing = true;
		try {
			this._status = await this.deps.refresh();
			// A first build is followed to its end however long it takes; any other refresh gives
			// up after MAX_REFRESH_POLLS.
			for (let i = 0; ; i++) {
				if (this._active) await this._run({ revalidate: true, poll: false });
				else if (i > 0) this._status = await this.deps.status();
				if (!this._status?.refreshing && !this._status?.building) break;
				if (!this._status.building && i >= MAX_REFRESH_POLLS - 1) break;
				await sleep(POLL_MS);
			}
		} catch (error) {
			log.warn('Refreshing the search index failed', error);
		} finally {
			this._refreshing = false;
		}
	}

	// =========================================================================
	// INTERNALS
	// =========================================================================

	private _go(params: SearchParams): void {
		this.deps.navigate(searchHref(params));
	}

	/**
	 * Ask for the current params' first rows. `revalidate`: the rows on screen already answer
	 * them, so keep them while asking again (as many as are loaded, so the list keeps its length).
	 */
	private async _run({ revalidate = false, poll = true } = {}): Promise<void> {
		const params = this._params;
		const token = ++this._token;
		this._abort?.abort();
		const controller = new AbortController();
		this._abort = controller;
		this._clearPoll();
		this._loadingMore = false;
		if (!revalidate) {
			this._loading = true;
			this._error = null;
		}
		const limit = revalidate
			? Math.min(MAX_LIMIT, Math.max(PAGE_SIZE, this._hits.length))
			: PAGE_SIZE;
		try {
			const res = await this.deps.query(
				{ ...toRequest(params), offset: 0, limit },
				controller.signal
			);
			if (token !== this._token) return;
			this._hits = res.hits;
			this._total = res.total;
			this._places = res.places ?? [];
			this._maybeMeant = res.maybe_meant ?? [];
			this._didYouMean = res.did_you_mean;
			this._status = res.status;
			this._shownKey = searchKey(params);
			this._error = null;
			if (poll && res.status.building) this._schedulePoll();
		} catch (error) {
			if (token !== this._token || controller.signal.aborted) return;
			log.warn('Search failed', error);
			if (!revalidate) {
				this._hits = [];
				this._total = 0;
				this._places = [];
				this._maybeMeant = [];
				this._didYouMean = null;
				this._shownKey = searchKey(params);
				this._error = SEARCH_FAILED;
			}
		} finally {
			if (token === this._token) this._loading = false;
		}
	}

	/** While the index builds, rerun the search so the rows and the count fill in. */
	private _schedulePoll(): void {
		if (!this._active) return;
		this._poll = setTimeout(() => {
			this._poll = null;
			if (this._active) void this._run({ revalidate: true });
		}, POLL_MS);
	}

	private _clearPoll(): void {
		if (this._poll !== null) clearTimeout(this._poll);
		this._poll = null;
	}

	private _clearDebounce(): void {
		if (this._debounce !== null) clearTimeout(this._debounce);
		this._debounce = null;
	}

	/**
	 * An item changed while Search is open (an edit in the desktop detail pane, #101): ask again
	 * for the rows on screen, keeping them meanwhile. The write already updated the index.
	 */
	revalidate(): void {
		if (!this._active) return;
		void this._run({ revalidate: searchKey(this._params) === this._shownKey });
	}
}

/** `href` (from `searchHref`) with the app's base path. */
export function appSearchHref(href: string): string {
	return resolveNavHref(SEARCH_PATH) + href.slice(SEARCH_PATH.length);
}

/** The app's Search state. */
export const searchState = new SearchState({
	query: (req, signal) => searchApi.query(req, signal),
	refresh: () => searchApi.refresh(),
	status: () => searchApi.query({ limit: 1 }).then((res) => res.status),
	navigate: (href) =>
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolved by appSearchHref
		void goto(appSearchHref(href), { replaceState: true, keepFocus: true, noScroll: true }),
});
