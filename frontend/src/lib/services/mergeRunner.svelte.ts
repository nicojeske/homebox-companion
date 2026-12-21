/**
 * The merge runner (spec #45, Merge tags / Merge locations): runs an N-way merge as the bulk
 * runner runs a bulk action, from the frontend: one write per item, four at a time in list order
 * (`bulkPool.ts`), progress, per-item status, Stop and Retry failed. Two things differ: a merge
 * has no Undo (the result sheet never offers one), and after the last item moved a `finish` step
 * runs once (delete the merged-away Tags, rename the survivor). `finish` never runs while an
 * item is failed or not done, so nothing is deleted while something still points at it; Retry
 * failed runs the failed items again and then `finish` again.
 *
 * A job is plain functions the kind supplies (`tagMerge.ts`; the location merge brings its own),
 * so the runner and its sheet (`MergeRunSheet.svelte`) are shared. Nothing is persisted: a
 * reload ends the run, and the merge can simply be started again (items already moved are
 * skipped, `finish` is safe to repeat).
 */
import { errorMessage } from '$lib/utils/errorMessage';
import { createLogger } from '$lib/utils/logger';
import { BULK_CONCURRENCY, runPool } from './bulkPool';
import { refreshAfterItemWrite } from './itemStateChange';

const log = createLogger({ prefix: 'MergeRunner' });

/** One item's write: moved, nothing to do (it was moved already), or why not. */
export type MergeOutcome =
	| { kind: 'done' }
	| { kind: 'noop'; label: string }
	| { kind: 'failed'; reason: string };

export interface MergeJob {
	/** The result sheet's title while it runs: "Merging into Cables". */
	title: string;
	/** The confirm sheet's and the result sheet's title once done: "Merge into Cables". */
	name: string;
	/** What has to move, in the order it runs. */
	rows: Array<{ id: string; name: string }>;
	/** One item's write; throwing counts as failed. */
	perform(id: string): Promise<MergeOutcome>;
	/** After every item moved: delete what was merged away, rename the survivor. Safe to repeat. */
	finish(): Promise<void>;
	/**
	 * Optional: the items that need moving right now (what a Retry failed reads again, so an item
	 * that took a merged-away Tag after the run began is moved too before `finish` deletes it).
	 */
	rescan?(): Promise<Array<{ id: string; name: string }>>;
	/** The result sheet's line when it all worked: "Merged into Cables". */
	doneText: string;
	/** Name of the finish step in the problems list: "Deleting the merged tags". */
	finishName?: string;
}

export type MergeRowStatus = 'pending' | 'done' | 'skipped' | 'failed' | 'notDone';

export interface MergeRun {
	job: MergeJob;
	rows: Array<{ id: string; name: string; status: MergeRowStatus; reason?: string }>;
	/** `finish` ran without an error. */
	finished: boolean;
	finishError: string | null;
	closed: boolean;
}

export interface MergeProblem {
	id: string;
	name: string;
	kind: 'failed' | 'notDone';
	reason: string;
}

export interface MergeRunnerOptions {
	refresh?: () => void;
	concurrency?: number;
}

export class MergeRunner {
	/** A proposed merge waiting for the summary's button. */
	pending = $state<MergeJob | null>(null);
	run = $state<MergeRun | null>(null);
	running = $state(false);
	progress = $state({ finished: 0, total: 0 });

	#refresh: () => void;
	#concurrency: number;
	#stopRequested = false;
	#active: Promise<void> = Promise.resolve();

	constructor(options: MergeRunnerOptions = {}) {
		this.#refresh = options.refresh ?? (() => {});
		this.#concurrency = options.concurrency ?? BULK_CONCURRENCY;
	}

	get open(): boolean {
		return this.run !== null && !this.run.closed;
	}

	get counts(): { done: number; skipped: number; failed: number; notDone: number } {
		const run = this.run;
		const n = (s: MergeRowStatus) => run?.rows.filter((r) => r.status === s).length ?? 0;
		return { done: n('done'), skipped: n('skipped'), failed: n('failed'), notDone: n('notDone') };
	}

	/** Failed and not done items by name, and the finish step when it failed. */
	get problems(): MergeProblem[] {
		const run = this.run;
		if (!run) return [];
		const list: MergeProblem[] = run.rows
			.filter((r) => r.status === 'failed' || r.status === 'notDone')
			.map((r) => ({
				id: r.id,
				name: r.name,
				kind: r.status as 'failed' | 'notDone',
				reason: r.reason ?? '',
			}));
		if (run.finishError !== null) {
			list.push({
				id: 'finish',
				name: run.job.finishName ?? 'Finishing the merge',
				kind: 'failed',
				reason: run.finishError,
			});
		}
		return list;
	}

	get canRetry(): boolean {
		return !this.running && this.problems.length > 0;
	}

	/** Ask for the confirm sheet: nothing is written until `confirm()`. */
	propose(job: MergeJob): void {
		if (this.running) return;
		this.pending = job;
	}

	/** Propose and confirm in one go (the flow's summary step was the confirmation). */
	begin(job: MergeJob): Promise<void> {
		this.propose(job);
		return this.confirm();
	}

	cancelPending(): void {
		this.pending = null;
	}

	async confirm(): Promise<void> {
		const job = this.pending;
		if (!job || this.running) return;
		this.pending = null;
		this.run = {
			job,
			rows: job.rows.map((r) => ({ ...r, status: 'pending' })),
			finished: false,
			finishError: null,
			closed: false,
		};
		await this.#start(this.run.rows.map((_, i) => i));
	}

	/** Stop after the current items: running writes finish, the rest is not done. */
	async stop(): Promise<void> {
		this.#stopRequested = true;
		await this.#active;
	}

	/** Retry failed: the failed and not done items again, then the finish step. */
	async retry(): Promise<void> {
		const run = this.run;
		if (!run || !this.canRetry) return;
		const again: string[] = [];
		try {
			for (const found of (await run.job.rescan?.()) ?? []) {
				again.push(found.id);
				if (!run.rows.some((r) => r.id === found.id)) {
					run.rows.push({ ...found, status: 'pending' });
				}
			}
		} catch (error) {
			// Without the rescan the retry goes on with the rows it has; `finish` refuses what is in use.
			log.warn('Reading the items again failed', error);
		}
		const indices = run.rows.flatMap((r, i) =>
			r.status === 'failed' ||
			r.status === 'notDone' ||
			r.status === 'pending' ||
			again.includes(r.id)
				? [i]
				: []
		);
		for (const i of indices) run.rows[i] = { ...run.rows[i], status: 'pending', reason: undefined };
		await this.#start(indices);
	}

	/** Done: close the result sheet. */
	close(): void {
		if (this.run && !this.running) this.run.closed = true;
	}

	#start(indices: number[]): Promise<void> {
		const run = this.run!;
		this.running = true;
		this.#stopRequested = false;
		const active = this.#pass(run, indices)
			.catch((error) => log.error('Merge pass failed', error))
			.finally(() => {
				this.running = false;
			});
		this.#active = active;
		return active;
	}

	async #pass(run: MergeRun, indices: number[]): Promise<void> {
		this.progress = { finished: 0, total: indices.length };
		await runPool(
			indices,
			async (i) => {
				const row = run.rows[i];
				let outcome: MergeOutcome;
				try {
					outcome = await run.job.perform(row.id);
				} catch (error) {
					outcome = { kind: 'failed', reason: errorMessage(error, 'Something went wrong') };
				}
				if (outcome.kind === 'done') run.rows[i] = { ...row, status: 'done' };
				else if (outcome.kind === 'noop')
					run.rows[i] = { ...row, status: 'skipped', reason: outcome.label };
				else run.rows[i] = { ...row, status: 'failed', reason: outcome.reason };
			},
			{
				concurrency: this.#concurrency,
				shouldStop: () => this.#stopRequested,
				onResult: () => this.progress.finished++,
			}
		);
		for (const i of indices) {
			if (run.rows[i].status === 'pending') {
				run.rows[i] = { ...run.rows[i], status: 'notDone', reason: 'Stopped before this one' };
			}
		}
		// Deleting comes last, and only when nothing is left that still points at the merged-away.
		if (run.rows.every((r) => r.status === 'done' || r.status === 'skipped')) {
			try {
				await run.job.finish();
				run.finished = true;
				run.finishError = null;
			} catch (error) {
				run.finishError = errorMessage(error, 'Something went wrong');
			}
		}
		this.#refresh();
	}
}

export const mergeRunner = new MergeRunner({ refresh: refreshAfterItemWrite });
