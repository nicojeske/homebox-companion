/**
 * The Saved card of Quick-add (spec #192, #196): the item that was just saved, and what can still
 * happen to it before the next one starts. `item` is null while the form shows.
 *
 * - `takeScan`: a scan on the card. A spare tag goes on the saved item while that is not
 *   Tagged; every other code starts the next item and is applied to it, but not while photos of
 *   the saved item still wait for a retry.
 * - `putTag`: the tag on the saved item (asset-ID-only write, toast with Undo).
 * - `addPhotos` and `printTag`: the card's fixes for "No photo" and "Not tagged". They finish on
 *   the item they started on, also after the next one started. These photos go straight to the
 *   item, never into the form's photo list.
 * - `startNext`: a blank form for the next item, location kept.
 *
 * A write, an Undo or a read that ends after the next item started never touches the card or the
 * form: `update` names the item it is about.
 */
import { SvelteSet } from 'svelte/reactivity';
import type { ItemProblem } from '$lib/api/items';
import { addItemPhotos } from '$lib/services/addItemPhotos';
import type { ScanResultCard } from '$lib/scan/camera/cameraResult.svelte';
import { tagItem } from '$lib/services/tagItem';
import { formatAssetId, isTagged } from '$lib/utils/assetId';
import { errorMessage } from '$lib/utils/errorMessage';
import type { UsableCode } from './quickAddScan.svelte';
import type { TaskOutcome } from '$lib/scan/router.svelte';
import type { QuickAddPrintTagDeps } from './quickAddPrintTag.svelte';
import { TagPrintError, pairUp, type TagPair } from './tagPrint.svelte';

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
	/** The primary photo as taken on this device; none after a reload. */
	photo?: File | null;
	/** A photo added from the card is uploading. */
	addingPhoto?: boolean;
	/** Why a photo added from the card did not go up. */
	photoError?: string | null;
	/** A tag is printing for the item. */
	printing?: boolean;
}

export interface QuickAddSavedDeps extends Pick<
	QuickAddPrintTagDeps,
	'reserve' | 'print' | 'reprintLastAction' | 'notify'
> {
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
	/** Items that got a tag from here: a print's later retry leaves their number alone. */
	private readonly tagged = new SvelteSet<string>();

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

	/** Add photos to the saved item; the first one is primary when the card shows none. */
	async addPhotos(files: File[]): Promise<void> {
		const item = this._item;
		if (!item || item.addingPhoto) return;
		let shown = item.photo;
		this.update(item.id, { addingPhoto: true, photoError: null });
		const failure = await addItemPhotos(item.id, files, {
			primaryFirst: !shown,
			added: (file) => {
				if (shown) return;
				shown = file;
				this.update(item.id, { photo: file });
				this.fixed(item.id, 'no_photo');
				void this.refreshHints();
			},
		});
		this.update(item.id, { addingPhoto: false, photoError: failure });
		if (failure && this._item?.id !== item.id) {
			this.deps.say(`Could not add the photo to ${item.name}: ${failure}`, 'error');
		}
	}

	/**
	 * Print a tag for the saved item and put its number on it; the other label is a spare. Call
	 * straight from the click (the printer picker needs the gesture).
	 */
	async printTag(): Promise<void> {
		const item = this._item;
		if (!item || item.printing || isTagged(item.assetId)) return;
		this.update(item.id, { printing: true });
		try {
			const run = await this.deps.print(this.deps.reserve(2).then(pairUp), {
				retry: (same) => void this.tagPrinted(item, same[0]),
			});
			await this.tagPrinted(item, run.pairs[0]);
		} catch (error) {
			// The pipeline already toasted a TagPrintError (the reason and Reprint last).
			if (!(error instanceof TagPrintError)) this.deps.say('Printing failed', 'error');
		} finally {
			this.update(item.id, { printing: false });
		}
	}

	/** A tag went out for `item`: write its number, unless the item got one meanwhile. */
	private async tagPrinted(item: SavedItem, [own, spare]: TagPair): Promise<void> {
		const assetId = formatAssetId(own);
		if (this.tagged.has(item.id)) {
			this.deps.notify(
				`Printed ${assetId} and ${formatAssetId(spare)} · both spare`,
				this.deps.reprintLastAction()
			);
			return;
		}
		const name = () => (this._item?.id === item.id ? 'this item' : item.name);
		const written = await this.writeTag(
			item,
			assetId,
			(reason) => `Printed ${assetId}, but it was not saved to ${name()}: ${reason}`
		);
		if (!written) return;
		this.deps.notify(
			`Printed ${assetId} for ${name()} · spare\u00a0${formatAssetId(spare)}`,
			this.deps.reprintLastAction()
		);
	}

	/**
	 * Put a tag number on the saved item. The card shows it; the toast's Undo takes it off again,
	 * also after the card is gone. False (with the reason as a toast) when it was refused.
	 */
	async putTag(assetId: string): Promise<boolean> {
		if (!this._item) return false;
		return this.writeTag(this._item, assetId);
	}

	private async writeTag(
		item: SavedItem,
		assetId: string,
		refused?: (reason: string) => string
	): Promise<boolean> {
		try {
			await tagItem(item.id, assetId, {
				undone: () => {
					this.tagged.delete(item.id);
					this.setTag(item.id, item.assetId);
				},
			});
		} catch (err) {
			const fallback = `Could not put ${assetId} on the item`;
			this.deps.say(
				refused ? refused(errorMessage(err, 'the update failed')) : errorMessage(err, fallback),
				'error'
			);
			return false;
		}
		this.tagged.add(item.id);
		this.setTag(item.id, assetId);
		return true;
	}

	/** A hint that was just fixed goes at once, before the hints are read again. */
	private fixed(id: string, problem: ItemProblem): void {
		if (this._item?.id !== id) return;
		this.update(id, { problems: this._item.problems.filter((p) => p !== problem) });
	}

	private setTag(id: string, assetId: string | null): void {
		this.update(id, { assetId });
		if (isTagged(assetId)) this.fixed(id, 'not_tagged');
		if (this._item?.id !== id) return;
		this.deps.tagChanged(this._item);
		void this.refreshHints();
	}
}
