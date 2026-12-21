/**
 * The Needs a look block's state (spec #45): one item's open and dismissed problems, Dismiss with
 * its Undo and Restore. The block (`components/cleanup/NeedsALook.svelte`) is a view of it; it is
 * the same for the item page's strip, Search's detail pane and Cleanup's fix pane, so it keys on
 * an item id and knows nothing of where it is shown. `onchange` tells the host a dismissal or
 * restore happened (Cleanup re-reads its list). A fix itself is a component in
 * `components/cleanup/fixes/`; it needs nothing here.
 */
import { cleanup, type Dismissal } from '$lib/api/cleanup';
import { items, type ItemProblem, type ItemProblems, type VagueReason } from '$lib/api/items';
import { pairDismissals } from '$lib/cleanup/groups';
import { cleanupCounts } from '$lib/cleanup/counts.svelte';
import { kindOfProblem } from '$lib/cleanup/kinds';
import { undoableToast } from '$lib/services/undoableToast';

export interface NeedsALookDeps {
	problems(itemId: string): Promise<ItemProblems>;
	dismissals: {
		add(list: Dismissal[]): Promise<unknown>;
		remove(list: Dismissal[]): Promise<unknown>;
	};
	counts: { refresh(): Promise<void> };
	undoToast(message: string, undo: { run: () => Promise<unknown>; undone: string }): unknown;
}

const defaultDeps: NeedsALookDeps = {
	problems: (id) => items.problems(id),
	dismissals: {
		add: (list) => cleanup.dismissals.add(list),
		remove: (list) => cleanup.dismissals.remove(list),
	},
	counts: cleanupCounts,
	undoToast: undoableToast,
};

export class NeedsALook {
	itemId = $state<string | null>(null);
	/** In the server's order. */
	open = $state<ItemProblem[]>([]);
	dismissed = $state<ItemProblem[]>([]);
	catchAll = $state<{ id: string; name: string } | null>(null);
	vagueReason = $state<VagueReason | null>(null);
	/** The ids of the Likely duplicate group the item is in (itself included); empty when in none. */
	duplicateGroup = $state<string[]>([]);
	/** The tag number the item shares (behind `shared_asset_id`) and how many things hold it. */
	sharedAssetId = $state<{ assetId: string; count: number } | null>(null);
	status = $state<'idle' | 'ready' | 'error'>('idle');

	/** Bumped by each load so an answer that comes late is dropped. */
	#generation = 0;

	constructor(
		private deps: NeedsALookDeps = defaultDeps,
		private onchange?: () => void
	) {}

	/** Read the item's problems; a failure leaves the block empty (the page does not need it). */
	async load(itemId: string): Promise<void> {
		const mine = ++this.#generation;
		if (itemId !== this.itemId) this.#clear();
		this.itemId = itemId;
		try {
			const answer = await this.deps.problems(itemId);
			if (mine !== this.#generation) return;
			this.open = answer.problems;
			this.dismissed = answer.dismissed ?? [];
			this.catchAll = answer.catchAll ?? null;
			this.vagueReason = answer.vagueReason ?? null;
			this.duplicateGroup = answer.duplicateGroup ?? [];
			this.sharedAssetId = answer.sharedAssetId ?? null;
			this.status = 'ready';
		} catch {
			if (mine !== this.#generation) return;
			this.#clear();
			this.status = 'error';
		}
	}

	#clear(): void {
		this.open = [];
		this.dismissed = [];
		this.catchAll = null;
		this.vagueReason = null;
		this.duplicateGroup = [];
		this.sharedAssetId = null;
		this.status = 'idle';
	}

	/**
	 * Dismiss one problem with its kind's label: it leaves the open list at once and the toast's
	 * Undo brings it back. Throws, with everything put back, when the server refuses.
	 */
	async dismiss(problem: ItemProblem, itemName: string): Promise<void> {
		const itemId = this.itemId;
		if (!itemId) return;
		const entry = this.#dismissal(problem, itemId);
		const [open, dismissed] = [this.open, this.dismissed];
		this.open = open.filter((p) => p !== problem);
		this.dismissed = [...dismissed, problem];
		try {
			await this.deps.dismissals.add([entry]);
		} catch (err) {
			this.open = open;
			this.dismissed = dismissed;
			throw err;
		}
		void this.deps.counts.refresh();
		this.onchange?.();
		this.deps.undoToast(`${kindOfProblem(problem).dismissLabel}: ${itemName}`, {
			run: async () => {
				await this.deps.dismissals.remove([entry]);
				await this.#reloadAfterWrite(itemId);
			},
			undone: `Back in Needs a look: ${itemName}`,
		});
	}

	/**
	 * Not a duplicate: dismiss this item's pairs with the rest of its group (the others stay
	 * paired with each other). The toast's Undo brings them back; throws, with the group put
	 * back, when the server refuses.
	 */
	async notADuplicate(itemName: string): Promise<void> {
		const itemId = this.itemId;
		if (!itemId) return;
		const group = this.duplicateGroup;
		const entries = group
			.filter((id) => id !== itemId)
			.flatMap((other) => pairDismissals([itemId, other]));
		this.duplicateGroup = [];
		try {
			await this.deps.dismissals.add(entries);
		} catch (err) {
			this.duplicateGroup = group;
			throw err;
		}
		void this.deps.counts.refresh();
		this.onchange?.();
		this.deps.undoToast(`Not a duplicate: ${itemName}`, {
			run: async () => {
				await this.deps.dismissals.remove(entries);
				await this.#reloadAfterWrite(itemId);
			},
			undone: `Back in Needs a look: ${itemName}`,
		});
	}

	/** Bring a dismissed problem back. */
	async restore(problem: ItemProblem): Promise<void> {
		const itemId = this.itemId;
		if (!itemId) return;
		await this.deps.dismissals.remove([this.#dismissal(problem, itemId)]);
		await this.#reloadAfterWrite(itemId);
	}

	/** A Shared asset ID dismissal is about the number, any other about the item. */
	#dismissal(problem: ItemProblem, itemId: string): Dismissal {
		return problem === 'shared_asset_id' && this.sharedAssetId
			? { kind: problem, subject: [this.sharedAssetId.assetId] }
			: { kind: problem, subject: [itemId] };
	}

	async #reloadAfterWrite(itemId: string): Promise<void> {
		void this.deps.counts.refresh();
		this.onchange?.();
		if (this.itemId === itemId) await this.load(itemId);
	}
}
