/**
 * The Cleanup total (spec #45): what the tab, the sidebar entry and Home show. Always the
 * unscoped total of open problems (`?in=` never moves it). One owner like `searchCounts`:
 * `refresh()` reads it from the server, runs again when asked for while running, and keeps the
 * last number when a read fails. `adjust()` moves the shown number at once (a dismissal, its Undo)
 * before the next read confirms it.
 */
import { cleanup, type CleanupOverview } from '$lib/api/cleanup';

export interface CleanupCountsDeps {
	overview(): Promise<CleanupOverview>;
}

export class CleanupCountsState {
	private _total = $state<number | null>(null);
	private _overview = $state<CleanupOverview | null>(null);
	private running = false;
	private again = false;

	constructor(private deps: CleanupCountsDeps) {}

	/** Open problems in the whole inventory, `null` until the first answer. */
	get total(): number | null {
		return this._total;
	}

	/** The last unscoped overview (counts per kind, per Room), `null` until the first answer. */
	get overview(): CleanupOverview | null {
		return this._overview;
	}

	adjust(delta: number): void {
		if (this._total !== null) this._total = Math.max(0, this._total + delta);
	}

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
					const overview = await this.deps.overview();
					this._overview = overview;
					this._total = overview.total;
				} catch {
					// Keeps the last number; the next change or refresh tries again.
				}
			} while (this.again);
		} finally {
			this.running = false;
		}
	}

	reset(): void {
		this._total = null;
		this._overview = null;
	}
}

export const cleanupCounts = new CleanupCountsState({
	overview: () => cleanup.overview(),
});
