/**
 * Where a scan on `/add` goes (spec #192, #196). The code is read first; only then is it decided
 * who gets it, by what the screen shows at that moment:
 *
 * - a question is open (duplicate sheet, checklist): refused, nothing changes;
 * - a save or photo retry is running: a usable code is kept and handled when that ends
 *   (`settled`), as if it had been scanned on the Saved card; dropped with a message when nothing
 *   was saved. After "Save and photograph next" it belongs to the saved item alone: a spare tag
 *   goes on it, anything else is refused with a message, never carried to the next item;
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
import { isTagged } from '$lib/utils/assetId';
import { errorMessage } from '$lib/utils/errorMessage';
import type { ScannedCode } from '$lib/utils/scanCode';
import type { AssetTagNotice } from './quickAddAssetTag.svelte';
import type { QuickAddSaved, SavedItem } from './quickAddSaved.svelte';
import type { FormCode, QuickAddScan } from './quickAddScan.svelte';

const NOT_SAVED = 'The item was not saved: scan again afterwards';
const ON_ITS_PAGE = 'add it on its item page';
const notSetOn = (name: string) => `Not set on ${name}: ${ON_ITS_PAGE}`;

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
	/** The item of the last "Save and photograph next": scans made during it are about it. */
	private own: SavedItem | null = null;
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

	/** Some scan waits for the save to end. */
	get holding(): boolean {
		return this.kept.length > 0;
	}

	/**
	 * A save or photo retry ended: use the scans made meanwhile, in order, or drop them. `own`: the
	 * item they belong to, after "Save and photograph next". `ready` is waited for first.
	 */
	settled({
		saved,
		own = null,
		ready = Promise.resolve(),
	}: {
		saved: boolean;
		own?: SavedItem | null;
		ready?: Promise<unknown>;
	}): void {
		this.failed = !saved;
		this.own = own;
		const kept = this.kept.splice(0);
		if (kept.length === 0) return;
		if (!saved) {
			this.say(NOT_SAVED, 'warning');
			return;
		}
		this.using = (async () => {
			await ready;
			for (const code of kept) {
				try {
					// Read again: the item just saved may hold the tag now.
					const outcome = own
						? await this.onSaved(await this.scan.classify(code), own)
						: await this.handle(code, false);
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
		const own = madeWhileSaving ? this.own : null;
		if (screen.itemRun !== itemRun) {
			return this.refuse(own ? notSetOn(own.name) : 'Another item was started: scan again');
		}
		if (own && !screen.saving) return this.onSaved(found, own);
		if (found.kind === 'blocked') {
			if (!screen.saving && !this.saved.item) return this.scan.apply(found);
			// The Asset tag field is not there to say it.
			return this.refuseBlocked(found.notice);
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

	/** A scan that belongs to the item saved by "Save and photograph next". */
	private onSaved(found: FormCode, { id, name }: SavedItem): TaskOutcome | Promise<TaskOutcome> {
		if ('notForTask' in found) return found;
		switch (found.kind) {
			case 'blocked':
				return this.refuseBlocked(found.notice);
			case 'barcode':
				return this.refuse(`Barcode ${found.gtin} was not added to ${name}: ${ON_ITS_PAGE}`);
			case 'location':
				return this.refuse(
					`${name} is already saved: its location was not changed to ${found.path}`
				);
			case 'spare': {
				const card = this.saved.item;
				if (card?.id !== id) return this.refuse(notSetOn(name));
				if (isTagged(card.assetId))
					return this.refuse(`Tag ${found.assetId} was not set: ${name} already has a tag`);
				return this.saved.takeScan(found);
			}
		}
	}

	private refuseBlocked(notice: AssetTagNotice): false {
		return notice.kind === 'held'
			? this.refuse(`Already on ${notice.holder.name}`, openHolderAction(notice.holder))
			: this.refuse(notice.message);
	}

	private refuse(message: string, action?: ScanResult['action']): false {
		this.say(message, 'warning', action);
		return false;
	}
}
