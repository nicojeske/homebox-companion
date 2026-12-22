/**
 * The Saved card of Quick-add (spec #192, #196): the item that was just saved, and what can still
 * happen to it before the next one starts. `item` is null while the form shows.
 *
 * - `takeScan`: a scan on the card. A spare tag goes on the saved item while that is not
 *   Tagged; every other code starts the next item and is applied to it, but not while photos of
 *   the saved item still wait for a retry.
 * - `putTag`: the tag on the saved item (asset-ID-only write, toast with Undo).
 * - `startNext`: a blank form for the next item, location kept.
 *
 * A write, an Undo or a read that ends after the next item started never touches the card or the
 * form: `update` names the item it is about.
 */
import type { ItemProblem } from '$lib/api/items';
import type { ScanResultCard } from '$lib/scan/camera/cameraResult.svelte';
import { tagItem } from '$lib/services/tagItem';
import { isTagged } from '$lib/utils/assetId';
import { errorMessage } from '$lib/utils/errorMessage';
import type { UsableCode } from './quickAddScan.svelte';
import type { TaskOutcome } from '$lib/scan/router.svelte';

/** The Saved card's content. */
export interface SavedItem {
	id: string;
	name: string;
	/** The location's full path. */
	path: string;
	assetId: string | null;
	problems: ItemProblem[];
	/** The Catch-all location behind the `catch_all` hint. */
	catchAll?: { id: string; name: string } | null;
}

export interface QuickAddSavedDeps {
	/** The item's hints; none when they cannot be read. */
	readProblems(id: string, signal?: AbortSignal): Promise<Pick<SavedItem, 'problems' | 'catchAll'>>;
	/** The item's tag changed: keep the stored draft's marker (photos to retry) in step. */
	tagChanged(item: SavedItem): void;
	/** How many photos of the saved item still wait for a retry. */
	failedPhotos(): number;
	/** Start the next item: a blank form with the location kept. */
	startNext(): void;
	/** Put a code on the form. */
	apply(code: UsableCode): TaskOutcome;
	say(message: string, type: 'warning' | 'error'): void;
	/** The open camera's card: what the scan did. */
	show: ScanResultCard['show'];
}

export class QuickAddSaved {
	private _item = $state<SavedItem | null>(null);
	/** The newest read of the hints: an older answer is dropped. */
	private hintsRun = 0;

	constructor(private readonly deps: QuickAddSavedDeps) {}

	/** The saved item while the card shows. */
	get item(): SavedItem | null {
		return this._item;
	}

	show(item: SavedItem): void {
		this._item = item;
	}

	/** The card goes: only the new-item reset calls this. */
	clear(): void {
		this._item = null;
	}

	/** Change what the card says about item `id`; nothing when that item's card is gone. */
	update(id: string, patch: Partial<Omit<SavedItem, 'id'>>): void {
		if (this._item?.id !== id) return;
		this._item = { ...this._item, ...patch };
	}

	/** Read the hints of the saved item again (after a photo or a tag went on it). */
	async refreshHints(signal?: AbortSignal): Promise<void> {
		const id = this._item?.id;
		if (!id) return;
		const run = ++this.hintsRun;
		const hints = await this.deps.readProblems(id, signal);
		if (run === this.hintsRun) this.update(id, hints);
	}

	/** A scanned code the form can use, scanned while the card shows. */
	takeScan(code: UsableCode): TaskOutcome | Promise<TaskOutcome> {
		if (code.kind === 'spare' && this._item && !isTagged(this._item.assetId))
			return this.scanTag(code.assetId, this._item.name);
		if (this.deps.failedPhotos() > 0) {
			this.deps.say(
				"Retry the photos that didn't upload first, or tap Add another to skip them",
				'warning'
			);
			return false;
		}
		this.startNext();
		return this.deps.apply(code);
	}

	private async scanTag(assetId: string, name: string): Promise<boolean> {
		const done = await this.putTag(assetId);
		if (done) this.deps.show({ tone: 'ok', text: `Tag ${assetId} set on ${name}` });
		return done;
	}

	/** A blank form for the next item, with the location kept. */
	startNext(): void {
		this.deps.startNext();
	}

	/**
	 * Put a tag number on the saved item. The card shows it; the toast's Undo takes it off again,
	 * also after the card is gone. False (with the reason as a toast) when it was refused.
	 */
	async putTag(assetId: string): Promise<boolean> {
		const item = this._item;
		if (!item) return false;
		try {
			await tagItem(item.id, assetId, { undone: () => this.setTag(item.id, item.assetId) });
		} catch (err) {
			this.deps.say(errorMessage(err, `Could not put ${assetId} on the item`), 'error');
			return false;
		}
		this.setTag(item.id, assetId);
		return true;
	}

	private setTag(id: string, assetId: string | null): void {
		this.update(id, { assetId });
		if (this._item?.id !== id) return;
		this.deps.tagChanged(this._item);
		void this.refreshHints();
	}
}
