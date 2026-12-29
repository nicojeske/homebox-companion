/**
 * The scan router (spec #39): one app-wide queue every scanned code goes through,
 * from the BLE scanner today and the camera later, via the one entry point `submit`.
 *
 * - **Queue:** codes are handled one at a time, in order, never dropped.
 * - **Outside a task:** each code is resolved, looked up and decided by the scan rule
 *   (`rule.ts`). In a burst only the last code navigates; each earlier one shows a
 *   toast "<code> · a later scan wins" (checked before its lookup and again after a short
 *   settle window that follows it, so a burst whose lookups are quicker than the scanner
 *   still counts as one).
 *   Success is confirmed with `feedback(true)`, Search fallbacks and errors with
 *   `feedback(false)`.
 * - **Tasks:** a screen registers with `registerTask`, naming the code kinds it handles;
 *   while one is registered every code goes to the last registered task, in order, and the
 *   rule does not apply. A code of another kind leaves the task on screen with a warning
 *   toast naming it and **Open**, which applies the rule to that code. A handled code is
 *   confirmed with `feedback(true)`, or `feedback(false)` when the task returns `false`; on
 *   `'deferred'` the task gives the signal itself once it knows the outcome. A
 *   task may turn a handled code down (`{ notForTask }`): it then gets the same warning.
 *   `activeTask` (reactive) is what the task strip shows.
 * - **The camera's card** (`card`): while the full-screen camera reads for a task, each code
 *   starts a result there and the task's warnings go on it instead of a toast.
 *
 * The class knows nothing of Homebox or SvelteKit: its collaborators come in as
 * `ScanRouterDeps` (wired for the app in `scanRouter.svelte.ts`), so it is tested
 * with fakes.
 */

import { parseScannedCode, type ScannedCode } from '$lib/utils/scanCode';
import { decideScan, scanSucceeded, type ScanDecision, type ScanLookup } from './rule';
import type { ScanResultCard } from './camera/cameraResult.svelte';
import { foreignCodeMessage, lookingUpText, usedCodeMessage, type TaskTarget } from './task';

/** A toast's button: Open on the foreign-code warning. */
export interface ToastAction {
	label: string;
	run(): Promise<void>;
}

export interface ScanRouterDeps {
	/** Raw scanned text to a code, following shortened URLs first. Never throws. */
	resolve(raw: string): Promise<ScannedCode>;
	/** What the code is in Homebox (holders of an asset ID, the entity behind a URL). */
	lookup(code: ScannedCode, raw: string): Promise<ScanLookup>;
	/** Carry a decision out (navigate). `pastTask`: from Open on a task's warning. */
	open(decision: ScanDecision, pastTask?: boolean): Promise<void>;
	/** Physical confirmation: short buzz and green flash (true), triple buzz and red flash (false). */
	feedback(ok: boolean): void;
	/** `group`: toasts of one group are all shown together (the later-scan-wins burst). */
	toast(
		message: string,
		type: 'info' | 'warning' | 'error',
		action?: ToastAction,
		group?: string
	): void;
	/** Where the open camera shows what a task did with a code (`cameraResult`). */
	card?: ScanResultCard;
	/**
	 * Outside a task, how long a looked-up code waits for a later one before it navigates
	 * (default 0). The window ends as soon as another code arrives. See `SCAN_SETTLE_MS`.
	 */
	settleMs?: number;
}

export type CodeKind = ScannedCode['kind'];

/**
 * What a task makes of a code: `false` when it failed or did nothing (triple buzz, red flash),
 * anything else when it was used (short buzz, green flash). A throw is an error toast and a fail.
 * `'deferred'`: the code was taken and the task signals later (the Move task, once its write has
 * settled); the router signals nothing and goes on with the next code.
 * `{ notForTask }`: the code is of a kind the task handles but not one it can use (an item's
 * label in a task for locations); it gets the foreign-code warning with **Open**, worded by the
 * task or, when null, as for any other foreign code.
 */
export type TaskOutcome = boolean | void | 'deferred' | { notForTask: string | null };

/** A screen that takes the scans over while it is on screen. */
export interface ScanTask {
	/** What the task strip names: "Moving" reads "Moving: scans go to this task". */
	label: string;
	/** The strip's "this task" (default) or "this field" for a task that is one field. */
	target?: TaskTarget;
	/** The code kinds the task uses; any other kind gets the warning toast with Open. */
	handles: readonly CodeKind[];
	/** Receives every handled code, resolved, with the raw scanned text. The next code waits for it. */
	onCode(code: ScannedCode, raw: string): TaskOutcome | Promise<TaskOutcome>;
	/** Leaves the task: when given, the task strip shows **Done**, which calls it. */
	done?: () => void;
	/**
	 * The task's own camera (the Move task's strip): the Scan button calls it instead of opening
	 * the full-screen camera. The strip it opens submits its codes through `scanRouter.submit`, like
	 * any other scanner.
	 */
	openCamera?: () => void;
	/**
	 * The next code is handed over without waiting for this one's answer, so a slow lookup does
	 * not hold back the next one's row (the Move task, #213 M12). The task then keeps scan order
	 * itself.
	 */
	overlaps?: boolean;
}

/** A queued code; `rule` codes skip the task (Open on the foreign-code warning). */
interface Queued {
	raw: string;
	rule: boolean;
}

/** The toast group of the "a later scan wins" toasts: the stack shows them all. */
export const LATER_SCAN_GROUP = 'later-scan';

/** How a code is named in a toast: its asset ID when it is one, else the scanned text. */
function codeLabel(code: ScannedCode, raw: string): string {
	return code.kind === 'asset' ? code.assetId : raw;
}

function errorMessage(err: unknown): string {
	return err instanceof Error ? err.message : String(err);
}

export class ScanRouter {
	/** True while codes are being handled (for a "Looking that up…" hint). */
	busy = $state(false);

	private readonly queue: Queued[] = [];
	/**
	 * Registrations, last one on top: each its own entry, so registering the same task again
	 * brings it to the top and each unregister removes only its own. Replaced, never mutated,
	 * so `activeTask` is reactive.
	 */
	private tasks = $state.raw<ReadonlyArray<{ task: ScanTask }>>([]);
	private draining: Promise<void> | null = null;
	/** Ends the current settle window early: a later code has arrived. */
	private endSettle: (() => void) | null = null;

	constructor(private readonly deps: ScanRouterDeps) {}

	/**
	 * The one entry point: queue raw scanned text. Resolves once the queue is empty
	 * again (callers need not wait; the BLE subscription doesn't).
	 */
	submit(raw: string): Promise<void> {
		return this.enqueue(raw, false);
	}

	/** Apply the rule to a code even while a task holds the scans, in its turn. */
	private openPastTask(raw: string): Promise<void> {
		return this.enqueue(raw, true);
	}

	private enqueue(raw: string, rule: boolean): Promise<void> {
		const text = raw.trim();
		if (text) {
			this.queue.push({ raw: text, rule });
			this.endSettle?.();
		}
		if (!this.draining && this.queue.length > 0) this.draining = this.drain();
		return this.draining ?? Promise.resolve();
	}

	/**
	 * Take the scans over until the returned function is called. The last registered
	 * task receives every code; the rule applies again once none is registered. To make a
	 * task that is already registered the one that receives the codes (several fields of
	 * one kind on a screen), unregister it and register it again.
	 */
	registerTask(task: ScanTask): () => void {
		const entry = { task };
		this.tasks = [...this.tasks, entry];
		return () => {
			this.tasks = this.tasks.filter((e) => e !== entry);
		};
	}

	/** The task holding the scans (the last registered), or `undefined` outside a task. */
	get activeTask(): ScanTask | undefined {
		return this.tasks.at(-1)?.task;
	}

	private async drain(): Promise<void> {
		this.busy = true;
		try {
			for (let next = this.queue.shift(); next !== undefined; next = this.queue.shift()) {
				await this.handle(next);
			}
		} finally {
			// Cleared in the same step that found the queue empty, so a code submitted
			// from here on starts a new drain instead of joining a finished one.
			this.busy = false;
			this.draining = null;
		}
	}

	/** Wait up to `settleMs` for a later code; returns at once if one is already queued. */
	private settle(): Promise<void> {
		const ms = this.deps.settleMs ?? 0;
		if (ms <= 0 || this.queue.some((next) => !next.rule)) return Promise.resolve();
		return new Promise((done) => {
			const finish = () => {
				clearTimeout(timer);
				this.endSettle = null;
				done();
			};
			const timer = setTimeout(finish, ms);
			this.endSettle = finish;
		});
	}

	/** A later code is waiting: this one only says so (outside a task). */
	private superseded(code: ScannedCode, raw: string): boolean {
		if (!this.queue.some((next) => !next.rule)) return false;
		this.deps.toast(
			`${codeLabel(code, raw)} · a later scan wins`,
			'info',
			undefined,
			LATER_SCAN_GROUP
		);
		return true;
	}

	private async handle({ raw, rule }: Queued): Promise<void> {
		let task: ScanTask | undefined;
		try {
			// Open on a warning is the user's choice: it is never superseded.
			const ruleOnly = rule || !this.activeTask;
			if (!rule && ruleOnly && this.superseded(parseScannedCode(raw), raw)) return;

			const code = await this.deps.resolve(raw);
			task = rule ? undefined : this.activeTask;
			if (task) {
				const given = this.giveToTask(task, code, raw);
				if (!task.overlaps) await given;
				else {
					const taker = task;
					void given.catch((err) => this.fail(err, taker));
				}
				return;
			}

			const lookup = await this.deps.lookup(code, raw);
			if (!rule) {
				await this.settle();
				if (this.superseded(code, raw)) return;
			}

			const decision = decideScan(lookup);
			if (decision.open === 'search' && decision.warning) {
				this.deps.toast(decision.warning, 'warning');
			}
			this.deps.feedback(scanSucceeded(decision));
			await this.deps.open(decision, rule);
		} catch (err) {
			this.fail(err, task);
		}
	}

	private fail(err: unknown, task: ScanTask | undefined): void {
		const message = `Scan error: ${errorMessage(err)}`;
		const shown = task && this.deps.card?.show({ tone: 'fail', text: message });
		if (!shown) this.deps.toast(message, 'error');
		this.deps.feedback(false);
	}

	private async giveToTask(task: ScanTask, code: ScannedCode, raw: string): Promise<void> {
		const sayUnlessSaid = this.deps.card?.start({ tone: 'wait', text: lookingUpText(code) });
		if (!task.handles.includes(code.kind)) {
			this.warnForeign(foreignCodeMessage(code, raw, task.label), raw);
			return;
		}
		const outcome = await task.onCode(code, raw);
		if (typeof outcome === 'object') {
			this.warnForeign(outcome.notForTask ?? foreignCodeMessage(code, raw, task.label), raw);
			return;
		}
		const used = outcome !== false;
		// Does nothing when the task said something itself: that took the first result's place.
		sayUnlessSaid?.(
			used
				? { tone: 'ok', text: usedCodeMessage(code, raw, task.label) }
				: { tone: 'fail', text: foreignCodeMessage(code, raw, task.label) }
		);
		if (outcome !== 'deferred') this.deps.feedback(used);
	}

	/** A code the task does not use: the warning with Open (the rule, past the task) and a fail. */
	private warnForeign(message: string, raw: string): void {
		const action = { label: 'Open', run: () => this.openPastTask(raw) };
		if (!this.deps.card?.show({ tone: 'fail', text: message, action })) {
			this.deps.toast(message, 'warning', action);
		}
		this.deps.feedback(false);
	}
}
