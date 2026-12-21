/**
 * Lent out and Gone counts (spec #41, Counts): what the sidebar, the More sheet, the More tab's
 * dot and Home's Lent out card show. One owner; `refresh()` reads them from the server (which
 * answers from the search index, overdue by this device's date). It runs when the app opens,
 * after the index refreshed, and after every item state change (`changeItemState`). A refresh
 * asked for while one runs is run again afterwards, so the newest state always wins.
 */
import { search as searchApi } from '$lib/api/search';
import type { SearchCounts } from '$lib/types';

export interface CountsDeps {
	counts(): Promise<SearchCounts>;
}

export class SearchCountsState {
	private _counts = $state<SearchCounts | null>(null);
	private running = false;
	private again = false;

	constructor(private deps: CountsDeps) {}

	/** The counts, `null` until the first answer. */
	get counts(): SearchCounts | null {
		return this._counts;
	}
	get lent(): number | null {
		return this._counts?.lent ?? null;
	}
	get overdue(): number {
		return this._counts?.overdue ?? 0;
	}
	get gone(): number | null {
		return this._counts?.gone ?? null;
	}
	/** Any loan is overdue: the More tab's dot. */
	get anyOverdue(): boolean {
		return this.overdue > 0;
	}

	/** Read the counts again. A failed read keeps what was shown. */
	async refresh(): Promise<void> {
		if (this.running) {
			this.again = true;
			return;
		}
		this.running = true;
		try {
			do {
				this.again = false;
				try {
					this._counts = await this.deps.counts();
				} catch {
					// The nav keeps its last numbers; the next change or refresh tries again.
				}
			} while (this.again);
		} finally {
			this.running = false;
		}
	}

	/** Forget the counts (sign out). */
	reset(): void {
		this._counts = null;
	}
}

export const searchCounts = new SearchCountsState({ counts: () => searchApi.counts() });
