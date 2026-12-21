/**
 * The compare of a Likely duplicate group (spec #45): one column per item, the one kept, the
 * values marked to take and the Keep summary's plan (`lib/cleanup/keepPlan.ts`). Shared by the
 * Cleanup fix pane, the one-at-a-time card and the item page's Compare sheet. "Not this one" and
 * "Not duplicates" are Dismissals of pairs, each with an Undo toast; the write of the keep itself
 * is #158's and takes `plan`.
 */
import { cleanup, type Dismissal } from '$lib/api/cleanup';
import { items } from '$lib/api/items';
import { cleanupCounts } from '$lib/cleanup/counts.svelte';
import { pairDismissals } from '$lib/cleanup/groups';
import { keepPlan, type KeepPlan } from '$lib/cleanup/keepPlan';
import { undoableToast } from '$lib/services/undoableToast';
import type { ItemDetail } from '$lib/types';

export interface CompareDeps {
	get(id: string): Promise<ItemDetail>;
	dismissals: {
		add(list: Dismissal[]): Promise<unknown>;
		remove(list: Dismissal[]): Promise<unknown>;
	};
	counts: { refresh(): Promise<void> };
	undoToast(message: string, undo: { run: () => Promise<unknown>; undone: string }): unknown;
}

const defaultDeps: CompareDeps = {
	get: (id) => items.get(id),
	dismissals: {
		add: (list) => cleanup.dismissals.add(list),
		remove: (list) => cleanup.dismissals.remove(list),
	},
	counts: cleanupCounts,
	undoToast: undoableToast,
};

export class Compare {
	columns = $state<ItemDetail[]>([]);
	status = $state<'idle' | 'loading' | 'ready' | 'error'>('idle');
	keptId = $state<string | null>(null);
	/** Field key -> the item whose value replaces the kept item's. */
	takes = $state<Record<string, string>>({});
	/** The item whose asset ID stays when several are Tagged. */
	assetFrom = $state<string | null>(null);

	/** The Keep summary's plan; null until one column is kept. */
	plan = $derived<KeepPlan | null>(
		this.keptId && this.columns.some((c) => c.id === this.keptId)
			? keepPlan(this.columns, this.keptId, {
					takes: this.takes,
					assetFrom: this.assetFrom ?? undefined,
				})
			: null
	);
	names = $derived(Object.fromEntries(this.columns.map((c) => [c.id, c.name])));

	#generation = 0;

	constructor(
		private deps: CompareDeps = defaultDeps,
		private onchange?: () => void
	) {}

	async load(ids: string[]): Promise<void> {
		const mine = ++this.#generation;
		this.status = 'loading';
		try {
			const found = await Promise.all(ids.map((id) => this.deps.get(id)));
			if (mine !== this.#generation) return;
			this.columns = found;
			if (this.keptId && !found.some((c) => c.id === this.keptId)) this.#resetKeep();
			this.status = 'ready';
		} catch {
			if (mine === this.#generation) this.status = 'error';
		}
	}

	#resetKeep(): void {
		this.keptId = null;
		this.takes = {};
		this.assetFrom = null;
	}

	keep(id: string): void {
		if (this.keptId === id || !this.columns.some((c) => c.id === id)) return;
		this.#resetKeep();
		this.keptId = id;
	}

	/** Mark the value of `fromId`'s column as taken for the kept item; marking again unmarks. */
	toggleTake(key: string, fromId: string): void {
		if (!this.keptId || fromId === this.keptId) return;
		const { [key]: current, ...rest } = this.takes;
		this.takes = current === fromId ? rest : { ...rest, [key]: fromId };
	}

	chooseAsset(itemId: string): void {
		this.assetFrom = itemId;
	}

	/** Take the item out of the group: its pairs with every other column are dismissed. */
	async notThisOne(id: string): Promise<void> {
		const at = this.columns.findIndex((c) => c.id === id);
		if (at < 0) return;
		const column = this.columns[at];
		const others = this.columns.filter((c) => c.id !== id).map((c) => c.id);
		const entries = others.map((o): Dismissal => ({ kind: 'duplicate', subject: [id, o] }));
		await this.#dismiss(entries, {
			apply: () => this.#removeColumn(id),
			revert: () => this.#insertColumn(column, at),
			message: `Not this one: ${column.name}`,
			undone: `Back in the group: ${column.name}`,
		});
	}

	/** Dismiss the whole group as not duplicates. */
	async notDuplicates(): Promise<void> {
		const entries = pairDismissals(this.columns.map((c) => c.id));
		const all = this.columns;
		await this.#dismiss(entries, {
			apply: () => (this.columns = []),
			revert: () => (this.columns = all),
			message: `Not duplicates: ${all[0]?.name ?? ''}`,
			undone: `Back on the list: ${all[0]?.name ?? ''}`,
		});
	}

	async #dismiss(
		entries: Dismissal[],
		how: { apply: () => void; revert: () => void; message: string; undone: string }
	): Promise<void> {
		how.apply();
		try {
			await this.deps.dismissals.add(entries);
		} catch (err) {
			how.revert();
			throw err;
		}
		void this.deps.counts.refresh();
		this.onchange?.();
		this.deps.undoToast(how.message, {
			run: async () => {
				await this.deps.dismissals.remove(entries);
				how.revert();
				void this.deps.counts.refresh();
				this.onchange?.();
			},
			undone: how.undone,
		});
	}

	#removeColumn(id: string): void {
		this.columns = this.columns.filter((c) => c.id !== id);
		if (this.keptId === id) this.#resetKeep();
		const takes = Object.fromEntries(Object.entries(this.takes).filter(([, from]) => from !== id));
		this.takes = takes;
		if (this.assetFrom === id) this.assetFrom = null;
	}

	#insertColumn(column: ItemDetail, at: number): void {
		if (this.columns.some((c) => c.id === column.id)) return;
		const list = [...this.columns];
		list.splice(Math.min(at, list.length), 0, column);
		this.columns = list;
	}
}
