/**
 * The scan router (spec #39): one app-wide queue every scanned code goes through,
 * from the BLE scanner today and the camera later, via the one entry point `submit`.
 *
 * - **Queue:** codes are handled one at a time, in order, never dropped.
 * - **Outside a task:** each code is resolved, looked up and decided by the scan rule
 *   (`rule.ts`). In a burst only the last code navigates; each earlier one shows a
 *   toast "<code> · a later scan wins" (checked before its lookup and again after).
 *   Success is confirmed with `feedback(true)`, Search fallbacks and errors with
 *   `feedback(false)`.
 * - **Tasks:** a screen registers with `registerTask`; while one is registered every
 *   code goes to the last registered task, in order, and the rule does not apply.
 *
 * The class knows nothing of Homebox or SvelteKit: its collaborators come in as
 * `ScanRouterDeps` (wired for the app in `scanRouter.svelte.ts`), so it is tested
 * with fakes.
 */

import { parseScannedCode, type ScannedCode } from '$lib/utils/scanCode';
import { decideScan, scanSucceeded, type ScanDecision, type ScanLookup } from './rule';

export interface ScanRouterDeps {
	/** Raw scanned text to a code, following shortened URLs first. Never throws. */
	resolve(raw: string): Promise<ScannedCode>;
	/** What the code is in Homebox (holders of an asset ID, the entity behind a URL). */
	lookup(code: ScannedCode, raw: string): Promise<ScanLookup>;
	/** Carry a decision out (navigate). */
	open(decision: ScanDecision): Promise<void>;
	/** Physical confirmation: short buzz and green flash (true), triple buzz and red flash (false). */
	feedback(ok: boolean): void;
	toast(message: string, type: 'info' | 'warning' | 'error'): void;
}

/** A screen that takes the scans over while it is on screen. */
export interface ScanTask {
	/** What the task strip names, e.g. "Moving" (the strip itself comes with task modes). */
	label: string;
	/** Receives every code, resolved, with the raw scanned text. The next code waits for it. */
	onCode(code: ScannedCode, raw: string): void | Promise<void>;
}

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

	private readonly queue: string[] = [];
	private readonly tasks: ScanTask[] = [];
	private draining: Promise<void> | null = null;

	constructor(private readonly deps: ScanRouterDeps) {}

	/**
	 * The one entry point: queue raw scanned text. Resolves once the queue is empty
	 * again (callers need not wait; the BLE subscription doesn't).
	 */
	submit(raw: string): Promise<void> {
		const text = raw.trim();
		if (text) this.queue.push(text);
		if (!this.draining && this.queue.length > 0) this.draining = this.drain();
		return this.draining ?? Promise.resolve();
	}

	/**
	 * Take the scans over until the returned function is called. The last registered
	 * task receives every code; the rule applies again once none is registered.
	 */
	registerTask(task: ScanTask): () => void {
		this.tasks.push(task);
		return () => {
			const index = this.tasks.lastIndexOf(task);
			if (index !== -1) this.tasks.splice(index, 1);
		};
	}

	private get task(): ScanTask | undefined {
		return this.tasks.at(-1);
	}

	private async drain(): Promise<void> {
		this.busy = true;
		try {
			for (let raw = this.queue.shift(); raw !== undefined; raw = this.queue.shift()) {
				await this.handle(raw);
			}
		} finally {
			// Cleared in the same step that found the queue empty, so a code submitted
			// from here on starts a new drain instead of joining a finished one.
			this.busy = false;
			this.draining = null;
		}
	}

	/** A later code is waiting: this one only says so (outside a task). */
	private superseded(code: ScannedCode, raw: string): boolean {
		if (this.queue.length === 0) return false;
		this.deps.toast(`${codeLabel(code, raw)} · a later scan wins`, 'info');
		return true;
	}

	private async handle(raw: string): Promise<void> {
		try {
			if (!this.task && this.superseded(parseScannedCode(raw), raw)) return;

			const code = await this.deps.resolve(raw);
			const task = this.task;
			if (task) {
				await task.onCode(code, raw);
				return;
			}

			const lookup = await this.deps.lookup(code, raw);
			if (this.superseded(code, raw)) return;

			const decision = decideScan(lookup);
			if (decision.open === 'search' && decision.warning) {
				this.deps.toast(decision.warning, 'warning');
			}
			this.deps.feedback(scanSucceeded(decision));
			await this.deps.open(decision);
		} catch (err) {
			this.deps.toast(`Scan error: ${errorMessage(err)}`, 'error');
			this.deps.feedback(false);
		}
	}
}
