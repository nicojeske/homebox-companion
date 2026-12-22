/**
 * The bulk runner (spec #44): runs one action over the selected items, shows the confirm sheet's
 * data, the progress and the result sheet's data, and keeps the run so Undo and Retry failed work
 * after the sheet is closed or the page reloaded.
 *
 * A Move with nothing unusual skips both sheets (`moveNow`, #212), and so does the Undo in its toast
 * unless an item could not be put back. A toast's Undo undoes the batch it names, also when another
 * action has run since.
 *
 * Generic over the action: a `BulkActionSpec` (plain data, `bulkActions.ts`) says what one item's
 * write is, and the runner does the rest: confirm first (nothing is written before `confirm()`),
 * four writes in flight in list order (`bulkPool.ts`), one persisted record in the undo store after
 * every phase, Stop (running writes finish, the rest is "not done"), Retry failed (the same action
 * on the failed and not done rows, into the same batch), and one Undo for the whole batch that
 * writes each done item's snapshot back with its own progress and Retry failed. One refresh of
 * counts and Search at the end of each pass (and about once a second during a long one); never a
 * toast per item.
 *
 * `onsettled(unresolvedIds)` tells the screen that started the run which items stay selected.
 */
import { errorMessage } from '$lib/utils/errorMessage';
import { createLogger } from '$lib/utils/logger';
import { showToast } from '$lib/stores/ui.svelte';
import { BULK_CONCURRENCY, runPool } from './bulkPool';
import {
	alreadyIn,
	performerFor,
	type BulkActionSpec,
	type BulkTarget,
	type Performer,
} from './bulkActions';
import { refreshAfterItemWrite } from './itemStateChange';
import { cleanup, type Dismissal } from '$lib/api/cleanup';
import {
	entryWeight,
	undoStore,
	type BulkRow,
	type BulkRunRecord,
	type UndoEntry,
	type UndoStore,
} from './undoStore.svelte';
import { UNDO_TOAST_MS } from './undoableToast';

const log = createLogger({ prefix: 'BulkRunner' });
const REFRESH_EVERY_MS = 1000;

/** How many items the entries stand for. */
const weightOf = (entries: readonly UndoEntry[]): number =>
	entries.reduce((n, e) => n + entryWeight(e), 0);

export interface BulkRunnerOptions {
	store?: Pick<UndoStore, 'load' | 'startBulkBatch' | 'add' | 'undo' | 'setBulkRun' | 'bulkBatch'>;
	perform?: (spec: BulkActionSpec) => Performer;
	refresh?: () => void;
	/** One call that dismisses a list (Dismiss runs); the server's by default. */
	dismiss?: (list: Dismissal[]) => Promise<unknown>;
	concurrency?: number;
}

export interface Problem {
	id: string;
	name: string;
	kind: 'failed' | 'notDone';
	reason: string;
}

export class BulkRunner {
	/** A proposed run waiting for the confirm sheet's button. */
	pending = $state<{ spec: BulkActionSpec; targets: BulkTarget[] } | null>(null);
	/** The current run's record (what is persisted); null before the first run. */
	run = $state<BulkRunRecord | null>(null);
	running = $state(false);
	/** Progress of the pass in progress or the last pass. */
	progress = $state({ finished: 0, total: 0 });
	/** The screen's callback, with the ids that stay selected. */
	onsettled: ((unresolvedIds: string[]) => void) | undefined;

	#store: NonNullable<BulkRunnerOptions['store']>;
	#perform: NonNullable<BulkRunnerOptions['perform']>;
	#refresh: () => void;
	#dismiss: (list: Dismissal[]) => Promise<unknown>;
	#concurrency: number;
	#stopRequested = false;
	#active: Promise<void> = Promise.resolve();

	constructor(options: BulkRunnerOptions = {}) {
		this.#store = options.store ?? undoStore;
		this.#perform = options.perform ?? performerFor;
		this.#refresh = options.refresh ?? refreshAfterItemWrite;
		this.#dismiss = options.dismiss ?? ((list) => cleanup.dismissals.add(list));
		this.#concurrency = options.concurrency ?? BULK_CONCURRENCY;
	}

	/** The result sheet is up. */
	get open(): boolean {
		return this.run !== null && !this.run.closed;
	}

	get counts():
		| { done: number; skipped: number; failed: number; notDone: number }
		| { undone: number; failed: number } {
		const run = this.run;
		if (!run) return { done: 0, skipped: 0, failed: 0, notDone: 0 };
		if (run.undoing) {
			return {
				undone: weightOf((this.#store.bulkBatch?.entries ?? []).filter((e) => e.undone)),
				failed: run.undoFailed.length,
			};
		}
		const n = (s: BulkRow['status']) => run.rows.filter((r) => r.status === s).length;
		return { done: n('done'), skipped: n('skipped'), failed: n('failed'), notDone: n('notDone') };
	}

	/** Failed and not done items by name with the reason (failed undo writes in undo mode). */
	get problems(): Problem[] {
		const run = this.run;
		if (!run) return [];
		if (run.undoing) {
			return run.undoFailed.map((f) => ({
				id: f.entryId,
				name: f.name,
				kind: 'failed' as const,
				reason: f.reason,
			}));
		}
		return run.rows
			.filter((r) => r.status === 'failed' || r.status === 'notDone')
			.map((r) => ({
				id: r.id,
				name: r.name,
				kind: r.status as 'failed' | 'notDone',
				reason: r.reason ?? '',
			}));
	}

	get canRetry(): boolean {
		return !this.running && this.problems.length > 0;
	}

	get canUndo(): boolean {
		const run = this.run;
		if (this.running || !run) return false;
		if (run.undoing && run.undoFailed.length > 0) return false;
		return this.#standing.length > 0;
	}

	/** Ask for the confirm sheet: nothing is written until `confirm()`. */
	propose(
		spec: BulkActionSpec,
		targets: BulkTarget[],
		onsettled?: (unresolvedIds: string[]) => void
	): void {
		if (this.running || targets.length === 0) return;
		this.pending = { spec, targets };
		this.onsettled = onsettled;
	}

	cancelPending(): void {
		this.pending = null;
	}

	/** The confirm sheet's button: start the batch. Resolves when the run has finished. */
	async confirm(): Promise<void> {
		const pending = this.pending;
		if (!pending || this.running) return;
		this.pending = null;
		await this.#begin(pending);
	}

	/**
	 * A Move with nothing unusual: no confirm sheet, and when every item went through (or was
	 * there already) no result sheet stays open either, only the toast with Undo.
	 */
	async moveNow(
		spec: BulkActionSpec,
		targets: BulkTarget[],
		onsettled?: (unresolvedIds: string[]) => void
	): Promise<void> {
		if (this.running || targets.length === 0) return;
		this.pending = null;
		this.onsettled = onsettled;
		await this.#begin({ spec, targets });
		const clean = this.run?.rows.every((r) => r.status === 'done' || r.status === 'skipped');
		if (clean) await this.#dismissSheet(true);
	}

	/** A new batch and its record, then the first pass. */
	async #begin(pending: { spec: BulkActionSpec; targets: BulkTarget[] }): Promise<void> {
		await this.#store.startBulkBatch(pending.spec.name);
		this.run = {
			spec: pending.spec,
			rows: pending.targets.map((t) => ({
				id: t.id,
				name: t.name,
				photoId: t.photoId,
				status: 'pending',
			})),
			undoing: false,
			undoFailed: [],
			closed: false,
		};
		await this.#store.setBulkRun(this.run);
		await this.#start(this.run.rows.map((_, i) => i));
	}

	/** Stop after the current items: running writes finish, the rest is not done. */
	async stop(): Promise<void> {
		this.#stopRequested = true;
		await this.#active;
	}

	/** Retry failed: the same action on just the failed (and not done) items. */
	async retry(): Promise<void> {
		const run = this.run;
		if (!run || !this.canRetry) return;
		if (run.undoing) return this.undo();
		const indices = run.rows.flatMap((r, i) =>
			r.status === 'failed' || r.status === 'notDone' ? [i] : []
		);
		for (const i of indices) run.rows[i] = { ...run.rows[i], status: 'pending', reason: undefined };
		await this.#start(indices);
	}

	/** Undo the whole batch: each done item's snapshot written back. */
	undo(): Promise<void> {
		const run = this.run;
		if (!run || this.running) return Promise.resolve();
		const entries = this.#standing;
		run.undoing = true;
		run.undoFailed = [];
		return this.#track(async () => {
			const failed = await this.#putBack(entries);
			run.undoFailed.push(...failed);
			await this.#store.setBulkRun(run);
			this.#refresh();
		});
	}

	/** The current batch's entries that are not undone. */
	get #standing(): UndoEntry[] {
		return (this.#store.bulkBatch?.entries ?? []).filter((e) => !e.undone);
	}

	/** Write each entry's snapshot back, with progress; resolves with those that failed. */
	async #putBack(entries: UndoEntry[]): Promise<BulkRunRecord['undoFailed']> {
		this.progress = { finished: 0, total: entries.length };
		let lastRefresh = Date.now();
		const results = await runPool(entries, (entry) => this.#store.undo(entry), {
			concurrency: this.#concurrency,
			shouldStop: () => this.#stopRequested,
			onResult: () => {
				this.progress.finished++;
				lastRefresh = this.#throttledRefresh(lastRefresh);
			},
		});
		return entries.flatMap((entry, i) => {
			const result = results[i];
			if (result?.ok) return [];
			return { entryId: entry.id, name: entry.name, reason: result?.reason ?? 'Not done' };
		});
	}

	/** Done: close the result sheet; the toast offers Undo once more. */
	close(): Promise<void> {
		return this.#dismissSheet(false);
	}

	/**
	 * `quiet`: no sheet was up. The toast then names the items already there, and its Undo opens a
	 * sheet only when an item could not be put back.
	 */
	async #dismissSheet(quiet: boolean): Promise<void> {
		const run = this.run;
		if (!run || this.running) return;
		run.closed = true;
		await this.#store.setBulkRun(run);
		const entries = this.#standing;
		const left = weightOf(entries);
		if (run.undoing) return;
		const there = quiet ? run.rows.filter((r) => r.status === 'skipped').length : 0;
		if (left > 0) {
			const also = there > 0 ? ` · ${there} already there` : '';
			showToast(`${left} ${run.spec.past}${also}`, 'success', UNDO_TOAST_MS, {
				action: { label: 'Undo', run: () => void this.#undoFromToast(run, entries, quiet) },
			});
		} else if (
			there > 0 &&
			run.spec.kind === 'destination' &&
			run.spec.destination.kind === 'location'
		) {
			showToast(alreadyIn(there, run.spec.destination.name), 'info');
		}
	}

	/** After a reload: bring the last run's result sheet back unless it was closed. */
	async restore(): Promise<void> {
		if (this.run) return;
		await this.#store.load();
		const saved = this.#store.bulkBatch?.run;
		if (!saved || saved.closed) return;
		const run: BulkRunRecord = JSON.parse(JSON.stringify(saved));
		let cut = false;
		for (const row of run.rows) {
			if (row.status === 'pending') {
				row.status = 'notDone';
				row.reason = 'Interrupted by a reload';
				cut = true;
			}
		}
		this.run = run;
		if (cut) await this.#store.setBulkRun(run);
	}

	/** A toast's Undo: puts back `entries`, what `run` changed, whatever ran since. */
	async #undoFromToast(run: BulkRunRecord, entries: UndoEntry[], quiet: boolean): Promise<void> {
		while (this.running) await this.#active;
		if (this.run !== run) return this.#undoReplaced(run, entries);
		if (!quiet) run.closed = false;
		await this.undo();
		if (!quiet) return;
		if (run.undoFailed.length === 0) {
			showToast(`Undone: ${weightOf(entries)} ${run.spec.past}`, 'success');
			return;
		}
		run.closed = false;
		await this.#store.setBulkRun(run);
	}

	/**
	 * Undo of a batch another one has replaced: the sheets belong to the newer one, so toasts say
	 * what became of it. An item the newer batch changed again stays as that one left it.
	 */
	async #undoReplaced(run: BulkRunRecord, entries: UndoEntry[]): Promise<void> {
		const again = this.#standing.map((e) => e.itemId);
		const mine = entries.filter((e) => !e.undone && !again.includes(e.itemId));
		const kept = entries.filter((e) => !e.undone).length - mine.length;
		let failed: BulkRunRecord['undoFailed'] = [];
		await this.#track(async () => {
			failed = await this.#putBack(mine);
			this.#refresh();
		});
		if (failed.length > 0) {
			showToast(
				`${failed.length} of ${mine.length} couldn't be put back: ${failed[0].reason}`,
				'error',
				UNDO_TOAST_MS,
				{ action: { label: 'Undo', run: () => void this.#undoFromToast(run, mine, true) } }
			);
			return;
		}
		const since = kept > 0 ? ` · ${kept} changed again since` : '';
		showToast(`Undone: ${weightOf(mine)} ${run.spec.past}${since}`, 'success');
	}

	#throttledRefresh(last: number): number {
		const now = Date.now();
		if (now - last < REFRESH_EVERY_MS) return last;
		this.#refresh();
		return now;
	}

	/** Run `body` as the active pass: `running` is true meanwhile and Stop waits for it. */
	#track(body: () => Promise<void>): Promise<void> {
		this.running = true;
		this.#stopRequested = false;
		const active = body()
			.catch((error) => log.error('Bulk pass failed', error))
			.finally(() => {
				this.running = false;
			});
		this.#active = active;
		return active;
	}

	/**
	 * Dismiss: one call for every listed row, filed as one batch entry (spec #45). The call is
	 * all or nothing, so the rows end together: done, or failed with the call's reason.
	 */
	async #dismissRows(run: BulkRunRecord, indices: number[]): Promise<void> {
		const spec = run.spec;
		if (spec.kind !== 'dismiss') return;
		const dismissals = indices.map((i) => ({ kind: spec.problem, subject: [run.rows[i].id] }));
		try {
			await this.#dismiss(dismissals);
			await this.#store.add('bulk', {
				itemId: run.rows[indices[0]].id,
				name: `${indices.length} ${indices.length === 1 ? 'item' : 'items'}`,
				photoId: null,
				label: spec.past,
				dismissals,
			});
			for (const i of indices) run.rows[i] = { ...run.rows[i], status: 'done' };
		} catch (error) {
			const reason = errorMessage(error, 'Something went wrong');
			for (const i of indices) run.rows[i] = { ...run.rows[i], status: 'failed', reason };
		}
		this.progress.finished = indices.length;
	}

	#start(indices: number[]): Promise<void> {
		const run = this.run!;
		const perform = this.#perform(run.spec);
		return this.#track(async () => {
			this.progress = { finished: 0, total: indices.length };
			let lastRefresh = Date.now();
			if (run.spec.kind === 'dismiss') {
				if (indices.length > 0) await this.#dismissRows(run, indices);
				indices = [];
			}
			await runPool(
				indices,
				async (i) => {
					const row = run.rows[i];
					let outcome;
					try {
						outcome = await perform(row.id);
					} catch (error) {
						outcome = {
							kind: 'failed' as const,
							reason: errorMessage(error, 'Something went wrong'),
						};
					}
					if (outcome.kind === 'done') {
						await this.#store.add('bulk', {
							itemId: row.id,
							name: outcome.name,
							photoId: outcome.photoId,
							label: outcome.label,
							snapshot: outcome.snapshot,
						});
						run.rows[i] = { ...row, status: 'done' };
					} else if (outcome.kind === 'deleted') {
						// Nothing to undo: the row is done, the batch keeps no entry for it.
						run.rows[i] = { ...row, status: 'done' };
					} else if (outcome.kind === 'noop') {
						run.rows[i] = { ...row, status: 'skipped', reason: outcome.label };
					} else {
						run.rows[i] = { ...row, status: 'failed', reason: outcome.reason };
					}
				},
				{
					concurrency: this.#concurrency,
					shouldStop: () => this.#stopRequested,
					onResult: () => {
						this.progress.finished++;
						lastRefresh = this.#throttledRefresh(lastRefresh);
					},
				}
			);
			for (const i of indices) {
				if (run.rows[i].status === 'pending') {
					run.rows[i] = { ...run.rows[i], status: 'notDone', reason: 'Stopped before this one' };
				}
			}
			await this.#store.setBulkRun(run);
			this.#refresh();
			this.onsettled?.(this.problems.map((p) => p.id));
		});
	}
}

export const bulkRunner = new BulkRunner();
