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
 * - `undo`: the save is taken back (the item is deleted, photos with it, and the form gets the
 *   draft back), as long as the item is as this card left it (`watchChanges`). The card's own
 *   writes go through `own`, so they don't count as a change.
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
import {
	TagPrintError,
	bothSpare,
	pairUp,
	printedWithSpare,
	type TagPair,
} from './tagPrint.svelte';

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
	/** The save moved this tag here: Undo gives it back to `id`. */
	movedFrom?: { id: string; assetId: string };
	/** The item is as the card left it, so the save can be taken back. */
	undoable?: boolean;
	undoing?: boolean;
}

/** What the card put on the saved item, so that Undo brings it back to the form. */
export interface CardAdditions {
	photos: File[];
	tag: { assetId: string; printed: boolean } | null;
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
	/** A scanned spare tag went on the saved item. */
	tagSet(assetId: string): void;
	/** What the item looks like now: another answer means it was changed. */
	stampOf(id: string): Promise<string>;
	/** Delete the item, its photos with it. */
	remove(id: string): Promise<void>;
	/** Put a moved tag back on its old holder. */
	giveTagBack(assetId: string, holderId: string): Promise<unknown>;
	/** The saved item is deleted; `added` is what the card put on it. */
	removed(item: SavedItem, added: CardAdditions): void;
}

export class QuickAddSaved {
	private _item = $state<SavedItem | null>(null);
	/** The newest read of the hints: an older answer is dropped. */
	private hintsRun = 0;
	/** Items that got a tag from here: a print's later retry leaves their number alone. */
	private readonly tagged = new SvelteSet<string>();

	/** The photos the card added to the item it shows. */
	private photos: File[] = [];
	/** The number the card printed for its item. */
	private printed: string | null = null;

	/** What the item looked like when the card last wrote it. */
	private baseline: { id: string; stamp: string } | null = null;

	constructor(private readonly deps: QuickAddSavedDeps) {}

	/** The saved item while the card shows. */
	get item(): SavedItem | null {
		return this._item;
	}

	show(item: SavedItem): void {
		if (this._item?.id !== item.id) this.forgetAdditions();
		this._item = item;
	}

	/** The card goes: only the new-item reset calls this. */
	clear(): void {
		this._item = null;
		this.baseline = null;
		this.forgetAdditions();
	}

	private forgetAdditions(): void {
		this.photos = [];
		this.printed = null;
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

	/** Note what the saved item looks like now; from then on the save can be taken back. */
	async watchChanges(id: string): Promise<void> {
		try {
			const stamp = await this.deps.stampOf(id);
			if (this._item?.id !== id) return;
			this.baseline = { id, stamp };
			this.update(id, { undoable: true });
		} catch {
			this.noUndo(id);
		}
	}

	/** A write of the card's own on the item: it is no change made elsewhere. */
	async own<T>(id: string, write: () => Promise<T>): Promise<T> {
		if (this.baseline?.id !== id) return write();
		const clean = await this.unchanged(id).catch(() => false);
		const result = await write();
		if (clean) await this.watchChanges(id);
		else this.noUndo(id);
		return result;
	}

	private async unchanged(id: string): Promise<boolean> {
		const baseline = this.baseline;
		return baseline?.id === id && (await this.deps.stampOf(id)) === baseline.stamp;
	}

	private noUndo(id: string): void {
		if (this.baseline?.id === id) this.baseline = null;
		if (this._item?.undoable) this.update(id, { undoable: false });
	}

	/** Take the save back: delete the item, unless it was changed elsewhere since. */
	async undo(): Promise<void> {
		const item = this._item;
		if (!item?.undoable || item.undoing || item.printing || item.addingPhoto) return;
		this.update(item.id, { undoing: true });
		try {
			if (!(await this.unchanged(item.id))) {
				this.noUndo(item.id);
				this.deps.say(
					`${item.name} was changed since it was saved: open it to delete it`,
					'warning'
				);
				return;
			}
			await this.giveBack(item);
			await this.deps.remove(item.id);
			if (this._item?.id === item.id) this.deps.removed(this._item, this.additions(this._item));
		} catch (err) {
			this.deps.say(`Could not undo: ${errorMessage(err, 'something went wrong')}`, 'error');
		} finally {
			this.update(item.id, { undoing: false });
		}
	}

	/**
	 * A moved tag goes back first. The card then holds the item without it, and notes how it looks
	 * now, so a delete that fails can be tried again.
	 */
	private async giveBack({ id, assetId, movedFrom }: SavedItem): Promise<void> {
		if (!movedFrom || assetId !== movedFrom.assetId) return;
		await this.deps.giveTagBack(movedFrom.assetId, movedFrom.id);
		this.update(id, { assetId: null, movedFrom: undefined });
		if (this._item?.id === id) this.deps.tagChanged(this._item);
		await this.watchChanges(id);
	}

	private additions({ id, assetId }: SavedItem): CardAdditions {
		const tag =
			this.tagged.has(id) && assetId ? { assetId, printed: assetId === this.printed } : null;
		return { photos: [...this.photos], tag };
	}

	/** A scanned code the form can use, scanned while the card shows. */
	takeScan(code: UsableCode): TaskOutcome | Promise<TaskOutcome> {
		if (this._item?.undoing) {
			this.deps.say('Scan again once the item is removed', 'warning');
			return false;
		}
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
		if (done) {
			this.deps.show({ tone: 'ok', text: `Tag ${assetId} set on ${name}` });
			this.deps.tagSet(assetId);
		}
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
		const failure = await this.own(item.id, () =>
			addItemPhotos(item.id, files, {
				primaryFirst: !shown,
				added: (file) => {
					if (this._item?.id === item.id) this.photos.push(file);
					if (shown) return;
					shown = file;
					this.update(item.id, { photo: file });
					this.fixed(item.id, 'no_photo');
					void this.refreshHints();
				},
			})
		);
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
			this.deps.notify(bothSpare([own, spare]), this.deps.reprintLastAction());
			return;
		}
		const name = () => (this._item?.id === item.id ? 'this item' : item.name);
		const written = await this.writeTag(
			item,
			assetId,
			(reason) => `Printed ${assetId}, but it was not saved to ${name()}: ${reason}`
		);
		if (!written) return;
		if (this._item?.id === item.id) this.printed = assetId;
		this.deps.notify(
			printedWithSpare(`Printed ${assetId} for ${name()}`, spare),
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
			await this.own(item.id, () =>
				tagItem(item.id, assetId, {
					undone: () => {
						this.tagged.delete(item.id);
						this.setTag(item.id, item.assetId);
						if (this.baseline?.id === item.id) void this.watchChanges(item.id);
					},
				})
			);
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
