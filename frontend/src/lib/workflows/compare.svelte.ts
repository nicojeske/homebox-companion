/**
 * The compare of a Likely duplicate group (spec #45): one column per item, the one kept, the
 * values marked to take and the Keep summary's plan (`lib/cleanup/keepPlan.ts`). Shared by the
 * Cleanup fix pane, the one-at-a-time card and the item page's Compare sheet. "Not this one" and
 * "Not duplicates" are Dismissals of pairs, each with an Undo toast. `runKeep` is the Keep write
 * (no Undo): one server call; a failed step is kept in `failure` and the next `runKeep` is a Retry
 * that sends the steps already done back.
 */
import {
	cleanup,
	type Dismissal,
	type KeepRequestBody,
	type KeepResult,
	type KeepStep,
} from '$lib/api/cleanup';
import { items } from '$lib/api/items';
import { cleanupCounts } from '$lib/cleanup/counts.svelte';
import { pairDismissals } from '$lib/cleanup/groups';
import { keepPlan, type KeepPlan } from '$lib/cleanup/keepPlan';
import { keepRequest, type KeepProgress } from '$lib/cleanup/keepRequest';
import { refreshAfterItemWrite } from '$lib/services/itemStateChange';
import { undoableToast } from '$lib/services/undoableToast';
import type { ItemDetail } from '$lib/types';

export interface CompareDeps {
	get(id: string): Promise<ItemDetail>;
	dismissals: {
		add(list: Dismissal[]): Promise<unknown>;
		remove(list: Dismissal[]): Promise<unknown>;
	};
	counts: { refresh(): Promise<void> };
	keep(body: KeepRequestBody): Promise<KeepResult>;
	/** What the screens re-read after items were written and deleted. */
	afterKeep(): void;
	undoToast(message: string, undo: { run: () => Promise<unknown>; undone: string }): unknown;
}

const defaultDeps: CompareDeps = {
	get: (id) => items.get(id),
	dismissals: {
		add: (list) => cleanup.dismissals.add(list),
		remove: (list) => cleanup.dismissals.remove(list),
	},
	counts: cleanupCounts,
	keep: (body) => cleanup.keep(body),
	afterKeep: refreshAfterItemWrite,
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
	/** The summary's names for the columns: a name two columns share gets its column number. */
	names = $derived(
		Object.fromEntries(
			this.columns.map((c, i) => [
				c.id,
				this.columns.filter((o) => o.name === c.name).length > 1
					? `${c.name} (column ${i + 1})`
					: c.name,
			])
		)
	);

	/** True while the keep call runs. */
	busy = $state(false);
	/** The step the last keep stopped at, with the server's words; null when nothing failed. */
	failure = $state<{ step: KeepStep; detail: string } | null>(null);
	#progress: KeepProgress = { done: [], copied: [] };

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

	/** Write the plan: copy, clear asset IDs, write the kept item, delete the others. True when all
	 * of it is done; false with `failure` set (call again to Retry); throws when the call itself fails. */
	async runKeep(): Promise<boolean> {
		const plan = this.plan;
		if (!plan || this.busy) return false;
		this.busy = true;
		try {
			const result = await this.deps.keep(keepRequest(plan, this.#progress));
			const failed = result.steps.find((s) => s.status === 'failed');
			if (failed) {
				this.#progress = {
					done: result.steps.filter((s) => s.status === 'done').map((s) => s.step),
					copied: result.steps.find((s) => s.step === 'attachments')?.copied ?? [],
				};
				this.failure = { step: failed.step, detail: failed.detail };
				return false;
			}
			this.#clearProgress();
			this.columns = this.columns.filter((c) => c.id === plan.keptId);
			this.deps.afterKeep();
			this.onchange?.();
			return true;
		} finally {
			this.busy = false;
		}
	}

	#clearProgress(): void {
		this.#progress = { done: [], copied: [] };
		this.failure = null;
	}

	#resetKeep(): void {
		this.#clearProgress();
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
		this.#clearProgress();
		const { [key]: current, ...rest } = this.takes;
		this.takes = current === fromId ? rest : { ...rest, [key]: fromId };
	}

	chooseAsset(itemId: string): void {
		this.#clearProgress();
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
