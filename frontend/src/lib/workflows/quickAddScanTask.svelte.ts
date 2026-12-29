/**
 * Where a scan on `/add` goes (spec #192, #196). The code is read first; only then is it decided
 * who gets it, by what the screen shows at that moment:
 *
 * - a question is open (duplicate sheet, checklist): refused, nothing changes;
 * - a save or photo retry is running: a usable code is kept and handled when that ends
 *   (`settled`), as if it had been scanned on the Saved card; dropped with a message when nothing
 *   was saved;
 * - the Saved card: `QuickAddSaved.takeScan`;
 * - the form: `QuickAddScan.apply`.
 *
 * A code the form cannot use only shows its message. A scan still being read when its form was
 * discarded or replaced is dropped with a message, so nothing lands on the next item late.
 */
import type { ScanResult } from '$lib/scan/camera/cameraResult.svelte';
import { openHolderAction } from '$lib/scan/openHolder';
import type { TaskOutcome } from '$lib/scan/router.svelte';
import { ANSWER_FIRST } from '$lib/scan/task';
import { errorMessage } from '$lib/utils/errorMessage';
import type { ScannedCode } from '$lib/utils/scanCode';
import type { QuickAddSaved } from './quickAddSaved.svelte';
import type { QuickAddScan } from './quickAddScan.svelte';

const NOT_SAVED = 'The item was not saved: scan again afterwards';

/** What the screen shows, read at each decision. */
export interface ScanTaskScreen {
	/** A question about the draft is open. */
	readonly asking: boolean;
	/** A save or a photo retry is running. */
	readonly saving: boolean;
	/** Counts the items: it changes when a new one starts. */
	readonly itemRun: number;
}

export class QuickAddScanTask {
	private kept: ScannedCode[] = [];
	/** The last save did not go through: a scan made during it is dropped. */
	private failed = false;
	/** The kept scans being used: a newer scan waits for them. */
	private using: Promise<void> = Promise.resolve();

	constructor(
		private readonly screen: ScanTaskScreen,
		private readonly scan: QuickAddScan,
		private readonly saved: QuickAddSaved,
		private readonly say: (
			message: string,
			type: 'info' | 'warning' | 'error',
			action?: ScanResult['action']
		) => void
	) {}

	async onCode(code: ScannedCode): Promise<TaskOutcome> {
		const madeWhileSaving = this.screen.saving;
		await this.using;
		return this.handle(code, madeWhileSaving);
	}

	/** A save or photo retry ended: use the scans made meanwhile, in order, or drop them. */
	settled({ saved }: { saved: boolean }): void {
		this.failed = !saved;
		const kept = this.kept.splice(0);
		if (kept.length === 0) return;
		if (!saved) {
			this.say(NOT_SAVED, 'warning');
			return;
		}
		this.using = (async () => {
			for (const code of kept) {
				try {
					// Read again: the item just saved may hold the tag now.
					const outcome = await this.handle(code, false);
					if (typeof outcome === 'object' && outcome.notForTask) {
						this.say(outcome.notForTask, 'warning');
					}
				} catch (err) {
					this.say(`Scan error: ${errorMessage(err, 'something went wrong')}`, 'error');
				}
			}
		})();
	}

	private async handle(code: ScannedCode, madeWhileSaving: boolean): Promise<TaskOutcome> {
		const { screen } = this;
		const { itemRun } = screen;
		if (screen.asking) return this.refuse(ANSWER_FIRST);
		const found = await this.scan.classify(code);
		// The screen may have moved on while Homebox was asked.
		if (screen.asking) return this.refuse(ANSWER_FIRST);
		if ('notForTask' in found) return found;
		if (screen.itemRun !== itemRun) return this.refuse('Another item was started: scan again');
		if (found.kind === 'blocked') {
			if (!screen.saving && !this.saved.item) return this.scan.apply(found);
			// The Asset tag field is not there to say it.
			const { notice } = found;
			return notice.kind === 'held'
				? this.refuse(`Already on ${notice.holder.name}`, openHolderAction(notice.holder))
				: this.refuse(notice.message);
		}
		if (screen.saving) {
			this.kept.push(code);
			this.say('Scan kept until the save is done', 'info');
			return true;
		}
		if (this.saved.item) return this.saved.takeScan(found);
		if (madeWhileSaving && this.failed) return this.refuse(NOT_SAVED);
		return this.scan.apply(found);
	}

	private refuse(message: string, action?: ScanResult['action']): false {
		this.say(message, 'warning', action);
		return false;
	}
}
