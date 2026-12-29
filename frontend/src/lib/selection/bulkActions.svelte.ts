/**
 * What a selection bar's button does, shared by every screen that owns a `Selection` (Search, the
 * location page): one controller per screen, one `BulkActionSheets` beside it. A new bulk action
 * adds its open flag and its case in `handle` here, and its sheet in `BulkActionSheets.svelte`;
 * the screens stay as they are.
 */
import { SvelteMap } from 'svelte/reactivity';
import { showToast } from '$lib/stores/ui.svelte';
import {
	alreadyIn,
	moveGate,
	readTarget,
	notGoneSpec,
	returnedSpec,
	type BulkActionSpec,
	type BulkTarget,
} from '$lib/services/bulkActions';
import { runPool } from '$lib/services/bulkPool';
import { bulkRunner } from '$lib/services/bulkRunner.svelte';
import { bulkPrintTags } from '$lib/workflows/bulkPrintTags.svelte';
import type { BulkActionHandler } from './actions';
import type { Selection } from './selection.svelte';

export interface BulkActionsOptions {
	/** The run is over (reload the screen's list); failed and not done items stay selected. */
	onsettled?: () => void;
	/** The ids of the rows on screen, in list order: the runner and Print tags follow it. */
	order?: () => readonly string[];
	/** One item as it is now; null when it cannot be read (the ticked snapshot is used). */
	read?: (id: string) => Promise<Partial<BulkTarget> | null>;
	/** Cleanup lists: the Dismiss · reason action's spec (absent: the bars do not offer it). */
	dismiss?: () => BulkActionSpec | null;
}

export class BulkActions<T extends { id: string }> {
	movePicking = $state(false);
	addTagPicking = $state(false);
	removeTagPicking = $state(false);
	deleting = $state(false);
	goneOpen = $state(false);
	lendOpen = $state(false);
	/** The ticked items are being re-read: presses wait. */
	reading = $state(false);

	/** What the last re-read found, by id; the targets use it over the ticked snapshot. */
	#fresh = new SvelteMap<string, Partial<BulkTarget>>();

	constructor(
		private readonly selection: Selection<T>,
		/** One ticked row as the runner's target: what the confirm sheet can say before any write. */
		private readonly targetOf: (item: T) => BulkTarget,
		private readonly options: BulkActionsOptions = {}
	) {}

	/**
	 * The ticked items as targets, in the screen's list order. Items ticked under an earlier query
	 * that are not in view go after the rows in view, in tick order.
	 */
	get targets(): BulkTarget[] {
		const rank: Record<string, number> = {};
		(this.options.order?.() ?? []).forEach((id, i) => (rank[id] = i));
		const ticked = this.selection.items;
		const position = (item: T) => rank[item.id] ?? Infinity;
		// Array.sort is stable: equal positions (not in view) keep their tick order.
		const ordered = [...ticked].sort((a, b) => position(a) - position(b));
		return ordered.map((item) => ({ ...this.targetOf(item), ...this.#fresh.get(item.id) }));
	}

	/** Read each ticked item again (four at a time): the snapshot taken at tick time may be old. */
	async refresh(): Promise<void> {
		const read = this.options.read ?? readTarget;
		const ids = this.selection.ids;
		this.reading = true;
		try {
			const found = await runPool(ids, (id) => read(id));
			this.#fresh.clear();
			ids.forEach((id, i) => {
				const now = found[i];
				this.#fresh.set(id, now ?? { unread: true });
			});
		} finally {
			this.reading = false;
		}
	}

	/**
	 * Propose the action to the runner; the failed and not done items stay selected, and with none
	 * of them select mode ends. A move to a
	 * location with nothing unusual does not wait for the confirm sheet.
	 */
	propose = async (spec: BulkActionSpec): Promise<void> => {
		const picked = this.selection.ids;
		await this.refresh();
		if (spec.kind === 'destination' && spec.destination.kind === 'location') {
			const { id, name } = spec.destination;
			// An item ticked during the re-read was not read: its state isn't known.
			const targets = this.targets.map((t) => (picked.includes(t.id) ? t : { ...t, unread: true }));
			if (targets.length === 0 || bulkRunner.running) return;
			const gate = moveGate(id, targets);
			if (gate === 'start') return bulkRunner.moveNow(spec, targets, this.#settled);
			if (gate === 'nothing') {
				showToast(alreadyIn(targets.length, name), 'info');
				return this.#settled([]);
			}
		}
		bulkRunner.propose(spec, this.targets, this.#settled);
	};

	/** A run is over: nothing left to act on ends select mode. */
	#settled = (unresolved: string[]): void => {
		this.selection.retain(unresolved);
		this.options.onsettled?.();
		if (unresolved.length === 0) this.selection.leave();
	};

	/**
	 * Print tags starts in the click (the printer picker needs the gesture): the items are re-read
	 * while it runs, and the numbers come from what they carry now.
	 */
	#print(): void {
		const count = this.selection.count;
		const read = async () => {
			await this.refresh();
			return this.targets.map((t) => ({
				id: t.id,
				name: t.name,
				photoId: t.photoId,
				assetId: t.assetId ?? null,
			}));
		};
		void bulkPrintTags.start(
			read,
			(printed) => {
				this.selection.retain(this.selection.ids.filter((x) => !printed.includes(x)));
				this.options.onsettled?.();
				if (this.selection.count === 0) this.selection.leave();
			},
			count
		);
	}

	/** The bars' `onaction`. */
	handle: BulkActionHandler = async (id) => {
		if (bulkRunner.running || this.reading) return;
		if (id === 'print') return this.#print();
		if (id === 'dismiss') {
			// The rows already say what they are: no re-read before the confirm sheet.
			const spec = this.options.dismiss?.();
			if (spec) bulkRunner.propose(spec, this.targets, this.#settled);
			return;
		}
		if (id === 'returned') return this.propose(returnedSpec());
		if (id === 'notGone') return this.propose(notGoneSpec());
		// The sheets that follow name what the items carry now.
		await this.refresh();
		if (id === 'move') this.movePicking = true;
		if (id === 'addTag') this.addTagPicking = true;
		if (id === 'removeTag') this.removeTagPicking = true;
		if (id === 'gone') this.goneOpen = true;
		if (id === 'lend') this.lendOpen = true;
		if (id === 'delete') this.deleting = true;
	};
}
