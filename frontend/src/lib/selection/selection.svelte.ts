/**
 * The selection of item lists (spec #44, Selection): which items are ticked, kept as id to item
 * so a bulk action can name them whatever list they were ticked in. Not tied to a screen: Search,
 * the location page and Cleanup each own an instance and pass their ordered rows.
 *
 * `active` is select mode (the phone's round checks and bar); ticking anything turns it on, so
 * the desk's checkboxes need no separate mode. `leave()` ends it and clears the ticks.
 */
import { SvelteMap } from 'svelte/reactivity';

export class Selection<T extends { id: string }> {
	private readonly _items = new SvelteMap<string, T>();
	private _active = $state(false);
	/** The last ticked row, where a shift-click range starts. */
	private _anchor: string | null = null;

	get active(): boolean {
		return this._active;
	}

	get count(): number {
		return this._items.size;
	}

	/** Ticked ids, in the order they were ticked. */
	get ids(): string[] {
		return [...this._items.keys()];
	}

	get items(): T[] {
		return [...this._items.values()];
	}

	has(id: string): boolean {
		return this._items.has(id);
	}

	toggle(item: T): void {
		if (this._items.has(item.id)) this._items.delete(item.id);
		else {
			this._items.set(item.id, item);
			this._active = true;
		}
		this._anchor = item.id;
	}

	/** Tick the rows from the anchor to `toId` in `ordered` (shift-click); just `toId` without a usable anchor. */
	range(ordered: readonly T[], toId: string): void {
		const to = ordered.findIndex((r) => r.id === toId);
		if (to === -1) return;
		const from = this._anchor === null ? -1 : ordered.findIndex((r) => r.id === this._anchor);
		const [lo, hi] = from === -1 ? [to, to] : [Math.min(from, to), Math.max(from, to)];
		for (const row of ordered.slice(lo, hi + 1)) this._items.set(row.id, row);
		this._active = true;
		this._anchor = toId;
	}

	/** Tick all of `items`, keeping what is ticked already. */
	selectAll(items: readonly T[]): void {
		for (const item of items) this._items.set(item.id, item);
		if (items.length > 0) this._active = true;
	}

	/** Everything of the current query is ticked: the button then reads Clear all. */
	isAllTicked(queryIds: readonly string[]): boolean {
		return queryIds.length > 0 && queryIds.every((id) => this._items.has(id));
	}

	/** Clear all: untick the given ids (the query's), leaving ticks from elsewhere. */
	untickAll(ids: readonly string[]): void {
		for (const id of ids) this._items.delete(id);
	}

	/** Keep only `ids` ticked (the failed items after a run). */
	retain(ids: readonly string[]): void {
		for (const id of this.ids) if (!ids.includes(id)) this._items.delete(id);
	}

	enter(): void {
		this._active = true;
	}

	/** Untick everything; select mode stays on. */
	clear(): void {
		this._items.clear();
		this._anchor = null;
	}

	/** × / Back / leaving the screen: select mode off, nothing ticked. */
	leave(): void {
		this.clear();
		this._active = false;
	}
}
