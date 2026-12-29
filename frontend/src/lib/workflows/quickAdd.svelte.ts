/**
 * The Quick-add screen's workflow (spec #42): opening with presets and a location default, the
 * duplicate check, the one-call save with its photo uploads, the confirmation, Add another, the
 * draft kept on this device, Update this item, "Save and photograph next" and the Undo of a save. The form's fields live in `QuickAddForm`; its parts
 * (photos, AI, barcode, scans, asset tag, print) hang on this class; pages call these methods and
 * read the getters. The Saved card is `savedCard` (`quickAddSaved.svelte.ts`); every way to a new
 * item goes through `newItem`, the one reset.
 */
import { entities } from '$lib/api/entities';
import { items, type DuplicateCandidate } from '$lib/api/items';
import { cameraResult, tellScan } from '$lib/scan/camera/cameraResult.svelte';
import { cameraScan } from '$lib/scan/camera/cameraScan.svelte';
import { scanRouter } from '$lib/scan/scanRouter.svelte';
import { idbDraftStore, type DraftStore, type SavedMarker } from '$lib/services/quickAddDraftStore';
import { refreshAfterItemWrite } from '$lib/services/itemStateChange';
import { UNDO_TOAST_MS, notify } from '$lib/services/undoableToast';
import { locationStore } from '$lib/stores/locations.svelte';
import { showToast } from '$lib/stores/ui.svelte';
import { errorMessage } from '$lib/utils/errorMessage';
import { defaultLocation, loadLastLocation, saveLastLocation } from '$lib/utils/quickAddLocation';
import { untrack } from 'svelte';
import { readNextTag } from '$lib/scan/lookup';
import { recordRecentTags } from '$lib/utils/recentTags';
import { printerSettings } from './printerSettings.svelte';
import { QuickAddAi, offerAiTags, type TellResult } from './quickAddAi.svelte';
import { QuickAddAssetTag } from './quickAddAssetTag.svelte';
import { QuickAddBarcode } from './quickAddBarcode.svelte';
import { QuickAddForm, type FieldName, type FormSnapshot } from './quickAddForm.svelte';
import { QuickAddOneMore } from './quickAddOneMore.svelte';
import { QuickAddPhotos } from './quickAddPhotos.svelte';
import { PRESETS, type AppliedPreset, type PendingPreset } from './quickAddPresets';
import { QuickAddPrintTag } from './quickAddPrintTag.svelte';
import { QuickAddSaved, type CardAdditions, type SavedItem } from './quickAddSaved.svelte';
import { QuickAddScan, QUICK_ADD_HANDLES } from './quickAddScan.svelte';
import { QuickAddScanTask } from './quickAddScanTask.svelte';
import { ThisIsIt } from './quickAddThisIsIt.svelte';
import { tagPrint } from './tagPrint.svelte';

/** How long typing pauses before the draft is written. */
const DRAFT_DEBOUNCE_MS = 600;

/** How long Save waits for the open tag picker to hand over its Tags. */
const TAGS_WAIT_MS = 3000;

/** The save bar's "Draft saved on this device" is real: what the stored draft is doing. */
export type DraftStatus = 'none' | 'saving' | 'saved' | 'failed';

export type { SavedItem };

export class QuickAdd {
	readonly form = new QuickAddForm();
	/** Product barcode lookup: the exact match, then UPCitemdb (#114). */
	readonly barcode = new QuickAddBarcode(
		this.form,
		(found) => {
			// Save's own check covers the barcode, and an open question keeps its candidates.
			if (this._saving || this.asking) return;
			this.askDuplicates(found, 'barcode');
		},
		(message, undo) => this.notify(message, undo)
	);
	/** The photos on the form; they upload after the item is created. */
	readonly photos = new QuickAddPhotos();
	/** The photo AI: looks at the photos whenever one is added or removed (#115). */
	readonly ai = new QuickAddAi(this.form, this.photos, {
		onAnswer: (item, signal) => offerAiTags(this.form, item, signal),
	});
	/** "Update this item" on a likely duplicate: the checklist of what the draft gives the existing item. */
	readonly thisIsIt = new ThisIsIt(this.form, this.photos, () => this.discardDraft());
	/** "One more of these": adds 1 to an existing item with the scanned product barcode. */
	readonly oneMore = new QuickAddOneMore({
		drops: () => this.photos.items.length > 0 || this.form.field('assetTag').value.trim() !== '',
		itemRun: () => this.itemRun,
		added: () => this.addAnother(),
	});
	/** The Asset tag field's rules: spare, held (Move tag here), refused (#118). */
	readonly assetTag = new QuickAddAssetTag(this.form, {
		holdersOf: (id) => entities.holdersOf(id),
		nextTag: readNextTag,
		notify: (message, undo) => this.notify(message, undo),
	});
	/** Print tag beside the Asset tag field (#119). */
	readonly printTag = new QuickAddPrintTag(this.form, {
		reserve: (count) => printerSettings.reserve(count),
		print: (pairs, options) => tagPrint.print(pairs, options),
		reprintLastAction: () => tagPrint.reprintLastAction(),
		printed: () => this.assetTag.clearNotice(),
		notify: (message, action) => showToast(message, 'success', UNDO_TOAST_MS, { action }),
	});
	/** What a scanned location, product barcode or asset tag does to the form (#117, #118). */
	readonly scan = new QuickAddScan(this.form, this.barcode, {
		assetTag: this.assetTag,
		lookups: { get: (id) => entities.get(id), holdersOf: (id) => entities.holdersOf(id) },
		pathOf: (id) => locationStore.pathOf(id),
		notify: (message, undo) => this.notify(message, undo),
		show: (result) => cameraResult.show(result),
		tagSet: (assetId) => this.closeCameraOnTag(assetId),
	});
	/** The Saved card: the item just saved, its tag and hints, and the way to the next item. */
	readonly savedCard = new QuickAddSaved({
		readProblems: (id, signal) => this.readProblems(id, signal),
		tagChanged: (item) => {
			if (this.photos.items.length > 0) void this.keepSavedDraft(item);
		},
		failedPhotos: () => this.photos.items.length,
		startNext: () => this.addAnother(),
		apply: (code) => this.scan.apply(code),
		say: tellScan,
		show: (result) => cameraResult.show(result),
		tagSet: (assetId) => this.closeCameraOnTag(assetId),
		stampOf: async (id) => {
			const item = await items.get(id);
			// Photo changes don't move `updatedAt` (docs/homebox-api.md), so they count too.
			return [item.updatedAt, ...item.attachments.map((a) => a.id)].join('|');
		},
		remove: async (id) => {
			await items.delete(id);
			refreshAfterItemWrite();
		},
		giveTagBack: (assetId, holderId) => items.moveAssetId(assetId, holderId),
		removed: (item, added) => this.bringBack(item.name, added),
		reserve: (count) => printerSettings.reserve(count),
		print: (pairs, options) => tagPrint.print(pairs, options),
		reprintLastAction: () => tagPrint.reprintLastAction(),
		notify: (message, action) => showToast(message, 'success', UNDO_TOAST_MS, { action }),
	});
	/** Who gets a scan: the form, the Saved card, or nobody while a question is open. */
	private readonly scanTask = new QuickAddScanTask(this, this.scan, this.savedCard, tellScan);
	private _scanning = $state(false);
	private _saving = $state(false);
	private _error = $state<string | null>(null);
	private _tagStopped = $state(false);
	private _itemRun = 0;
	/**
	 * The open duplicate sheet: its candidates, what asked (a barcode match or Save's check) and the
	 * product barcode the form had then.
	 */
	private _duplicates = $state<{
		candidates: DuplicateCandidate[];
		origin: 'barcode' | 'save';
		barcode: string;
	} | null>(null);
	private _photoTotal = $state(0);
	private _draftStatus = $state<DraftStatus>('none');
	private _draftRestored = $state(false);
	private _pending = $state<PendingPreset | null>(null);
	private draftTimer: ReturnType<typeof setTimeout> | undefined;
	/** Bumped when the draft is dropped, so a write still in flight does not report afterwards. */
	private draftEpoch = 0;
	/** The draft of the item just saved, for the card's Undo. */
	private entered: {
		form: FormSnapshot;
		photos: File[];
		read: boolean[];
		primaryPending: boolean;
	} | null = null;
	/** "Save and photograph next": the shots that wait for the next item. */
	private next: File[] | null = null;
	/** The save under way goes straight on to the next item. */
	private advance = false;

	constructor(private readonly draftStore: DraftStore = idbDraftStore) {}

	get phase(): 'form' | 'saved' {
		return this.savedCard.item ? 'saved' : 'form';
	}
	get saving(): boolean {
		return this._saving;
	}
	/** The save bar's error, until the next try. */
	get error(): string | null {
		return this._error;
	}
	/** A refused or held typed tag stopped the last save: the view shows the field. */
	get tagStopped(): boolean {
		return this._tagStopped;
	}
	get saved(): SavedItem | null {
		return this.savedCard.item;
	}
	/** The first field, in the form's order, whose typed value stops Save. */
	get fault(): FieldName | null {
		if (this.form.fieldError('quantity')) return 'quantity';
		if (this.form.fieldError('price')) return 'price';
		return this.barcode.error ? 'barcode' : null;
	}
	/** Counts the items: another number means what was under way belongs to an earlier one. */
	get itemRun(): number {
		return this._itemRun;
	}
	/** The duplicate sheet or a question opened from it waits for an answer (or One more's write). */
	get asking(): boolean {
		const { open, loading } = this.thisIsIt;
		return this._duplicates !== null || open || loading || this.oneMore.busy;
	}

	/** The likely duplicates the duplicate sheet shows; empty when the sheet is closed. */
	get duplicates(): DuplicateCandidate[] {
		return this._duplicates?.candidates ?? [];
	}
	/** How many photos the saved item was given to upload, and how many still wait for a retry. */
	get photoSummary(): { total: number; failed: number } {
		return { total: this._photoTotal, failed: this.photos.items.length };
	}

	/**
	 * Tell the AI: `/correct` with the photos, the fields and the form's note. Quick-add is one
	 * item, so the AI is asked for one and never splits. Nothing while saving or confirming.
	 */
	tellAi(): Promise<TellResult> {
		if (this._saving || this.phase !== 'form') return Promise.resolve('failed');
		return this.ai.tell();
	}

	/** A field or a photo: a draft the person is told about. A location alone is kept silently. */
	get hasContent(): boolean {
		return this.form.hasContent || this.photos.items.length > 0;
	}

	/** What is stored as the draft: content, or a picked location. */
	private get hasSomethingToKeep(): boolean {
		return this.form.hasSomethingToKeep || this.photos.items.length > 0;
	}

	/** What the stored draft is doing; "saved" only once it is really on this device. */
	get draftStatus(): DraftStatus {
		return this._draftStatus;
	}
	/** The draft came back from an earlier visit: the banner shows until Discard or Save. */
	get draftRestored(): boolean {
		return this._draftRestored;
	}
	/** A preset way in that waits for "Add to current draft" or "Start new". */
	get pendingPreset(): PendingPreset | null {
		return this._pending;
	}

	/** `/add` is registered as a scan task (touch devices only): the Listening line shows. */
	get scanning(): boolean {
		return this._scanning;
	}

	/**
	 * Take the scans over while `/add` is open (touch devices; the page decides). The task stays
	 * registered through Save and Add another. Returns the function that ends it.
	 */
	startScanning(): () => void {
		const unregister = scanRouter.registerTask({
			label: 'Adding',
			handles: QUICK_ADD_HANDLES,
			onCode: (code) => this.scanTask.onCode(code),
		});
		this._scanning = true;
		return () => {
			unregister();
			this._scanning = false;
		};
	}

	/**
	 * Load the stored draft into the form and photos. Resolves true when there was one; the banner
	 * shows only when it has content. A draft whose item was already created comes back as the confirmation with its failed photos.
	 */
	async restoreDraft(): Promise<boolean> {
		// A form already filled in this session is newer than anything stored.
		if (this.hasSomethingToKeep) return false;
		const draft = await this.draftStore.load();
		if (!draft) return false;
		this.form.restore(draft.form);
		this.photos.restore(draft.photos, {
			primaryPending: draft.saved?.primaryPending,
			read: draft.photosRead,
		});
		this._draftStatus = 'saved';
		if (draft.saved) {
			const { id, name, path, assetId } = draft.saved;
			this._photoTotal = draft.photos.length;
			this.savedCard.show({ id, name, path, assetId, problems: [] });
			void this.savedCard.refreshHints();
		} else {
			this._draftRestored = this.hasContent;
		}
		return true;
	}

	/**
	 * Keep the stored draft in step with the form and photos: writes after typing pauses,
	 * removes it when there is nothing left to keep. Start it after `restoreDraft`. Returns the stop function.
	 */
	watchDraft(debounceMs = DRAFT_DEBOUNCE_MS): () => void {
		let first = true;
		return $effect.root(() => {
			$effect(() => {
				// Reading the snapshots is what subscribes this effect to every piece of state.
				this.form.snapshot();
				this.photos.snapshot();
				this.photos.readSnapshot();
				const empty = !this.hasSomethingToKeep;
				const showingCard = this.phase === 'saved';
				// The first look changes nothing: an empty form must not delete a draft that was never
				// loaded, and a just restored draft is not an edit (its "last edited" time stays).
				const skip = first && (empty || untrack(() => this._draftStatus) === 'saved');
				first = false;
				if (!skip) untrack(() => this.queueDraft(empty, showingCard, debounceMs));
			});
			return () => clearTimeout(this.draftTimer);
		});
	}

	private queueDraft(empty: boolean, showingCard: boolean, debounceMs: number): void {
		clearTimeout(this.draftTimer);
		if (showingCard) return;
		if (empty) {
			void this.dropDraft();
			return;
		}
		this._draftStatus = 'saving';
		this.draftTimer = setTimeout(() => void this.flushDraft(), debounceMs);
	}

	/** Start the photo AI watching the photos (not while saving or on the confirmation). Returns stop. */
	watchAi(): () => void {
		return this.ai.watch(() => !this._saving && this.phase === 'form');
	}

	/** Write the draft now (the tab is going to the background). */
	async flushDraft(): Promise<void> {
		clearTimeout(this.draftTimer);
		// Saving and the confirmation own the stored draft (`keepSavedDraft`).
		if (this._saving || this.phase === 'saved') return;
		if (!this.hasSomethingToKeep) return;
		const epoch = this.draftEpoch;
		const ok = await this.draftStore.save({
			form: this.form.snapshot(),
			photos: this.photos.snapshot(),
			photosRead: this.photos.readSnapshot(),
			updatedAt: Date.now(),
		});
		if (epoch === this.draftEpoch) this._draftStatus = ok ? 'saved' : 'failed';
	}

	/**
	 * The item exists: keep only what is still to upload in the stored draft, with the item's
	 * marker, so a reload brings the confirmation (with Retry) back and never the form again.
	 * Nothing to upload drops the draft.
	 */
	private async keepSavedDraft(saved: SavedItem): Promise<void> {
		if (this.photos.items.length === 0) return this.dropDraft();
		clearTimeout(this.draftTimer);
		this.draftEpoch++;
		const marker: SavedMarker = {
			id: saved.id,
			name: saved.name,
			path: saved.path,
			assetId: saved.assetId,
			primaryPending: this.photos.primaryPending,
		};
		await this.draftStore.save({
			form: this.form.snapshot(),
			photos: this.photos.snapshot(),
			updatedAt: Date.now(),
			saved: marker,
		});
	}

	/** Remove the stored draft and everything that says one exists. */
	private async dropDraft(): Promise<void> {
		clearTimeout(this.draftTimer);
		this.draftEpoch++;
		this._draftStatus = 'none';
		this._draftRestored = false;
		await this.draftStore.clear();
	}

	/**
	 * Start with what the way in knows (`?location=<id>`, `?barcode=`, `?tag=`; see
	 * `quickAddPresets.ts`). Without content (a picked location does not count, and the link's own
	 * wins) each preset applies at once; while a draft has content the first usable one waits as `pendingPreset` for Add to current draft / Start new. Then
	 * the Location falls back to the last one used on this device (chip Last used). Call once the
	 * location tree is loaded, after `restoreDraft`.
	 */
	open(params: Record<string, string | null | undefined>): void {
		const ctx = { pathOf: (id: string) => locationStore.pathOf(id) };
		const given = PRESETS.flatMap((preset) => {
			const value = params[preset.param];
			return value && preset.accepts(value, ctx) ? [{ preset, value }] : [];
		});
		if (given.length > 0 && this.hasContent) {
			this._pending = { param: given[0].preset.param, value: given[0].value };
		} else {
			for (const { preset, value } of given) {
				preset.apply(this.form, value, ctx);
				this.afterPreset(preset.param);
			}
			// A restored draft the preset changed is an edit: watching must write it.
			if (given.length > 0) this._draftStatus = 'none';
		}
		if (this.form.location) return;
		const found = defaultLocation({ remembered: loadLastLocation(), pathOf: ctx.pathOf });
		if (found) this.form.setLocation(found, found.source);
	}

	/** A preset that brings something to look up starts the lookup. */
	private afterPreset(param: string): void {
		if (param !== 'barcode') return;
		const gtin = this.form.field('barcode').value;
		if (gtin) void this.barcode.run(gtin);
	}

	private applyPending(): AppliedPreset | null {
		const pending = this._pending;
		this._pending = null;
		const preset = PRESETS.find((p) => p.param === pending?.param);
		if (!pending || !preset) return null;
		const before = this.form.snapshot();
		const message = preset.apply(this.form, pending.value, {
			pathOf: (id) => locationStore.pathOf(id),
		});
		this.afterPreset(pending.param);
		return { message, undo: this.onThisItem(() => this.form.restore(before)) };
	}

	/** "Add to current draft": the preset fills or replaces its field as a scan would. */
	addToDraft(): AppliedPreset | null {
		return this.applyPending();
	}

	/** "Start new" (the view confirms first): drop the draft, then apply the preset. */
	startNew(): void {
		const pending = this._pending;
		this.discardDraft();
		this._pending = pending;
		this.applyPending();
	}

	/** One Save at a time, only with Name and Location; clears the last error first. */
	private async attempt(task: () => Promise<void>): Promise<void> {
		if (this._saving || this.oneMore.busy || !this.form.canSave || !this.form.location) return;
		this._saving = true;
		this._error = null;
		this._tagStopped = false;
		try {
			await task();
		} finally {
			this._saving = false;
			this.afterSave();
		}
	}

	/** Show the card for what was saved, or (asked for) go on to the next item at once. */
	private afterSave(): void {
		const saved = this.saved;
		const own = this.advance ? saved : null;
		// Photos still to retry need the card, and so does a scan made meanwhile: it is this item's.
		const on = own !== null && this.photos.items.length === 0 && !this.scanTask.holding;
		let ready: Promise<void> | undefined;
		// A duplicate question keeps the wish for its answer.
		if (!this._duplicates) this.advance = false;
		if (on) {
			this.addAnother();
			showToast(`Saved ${own.name}`, 'success');
		} else if (saved) {
			ready = this.savedCard.watchChanges(saved.id);
		}
		this.scanTask.settled({ saved: saved !== null, own, ready });
	}

	/**
	 * "Save and photograph next": true when the save has started and the camera is to open, both
	 * straight from the tap (a file input only opens inside one). False when a value stops the
	 * save (`fault`). The shot goes to `takeShot`; a save that fails or asks about duplicates
	 * leaves the item on the form, and the shot waits for the one after it.
	 */
	photographNext(signal?: AbortSignal): boolean {
		if (this._saving || this.oneMore.busy || !this.form.canSave) return false;
		if (!this.barcode.validate() || this.fault || this.stopsForTag()) return false;
		this.next ??= [];
		this.advance = true;
		// The camera app can take the tab down with it: the draft goes first.
		void this.flushDraft();
		void this.save(signal);
		return true;
	}

	/** The photo from "Save and photograph next". */
	takeShot(file: File): void {
		if (!this.next) {
			this.photos.add([file]);
			return;
		}
		this.next.push(file);
		if (!this._saving)
			showToast('The new photo goes on the next item, once this one is saved', 'info');
	}

	/** A spare tag went on: a camera that would keep reading closes. */
	private closeCameraOnTag(assetId: string): void {
		if (cameraScan.mode === null) return;
		cameraScan.close();
		showToast(`Tag ${assetId} set`, 'success');
	}

	/**
	 * Save: first ask for likely duplicates (name, serial, barcode); any found open the duplicate
	 * sheet (`duplicates`) and nothing is written. A failing check never blocks the save. A typed
	 * value that can't be saved (`fault`: Quantity, Price, Product barcode), or a tag picker that
	 * stays open, stops it.
	 */
	save(signal?: AbortSignal): Promise<void> {
		return this.attempt(async () => {
			// `validate` first: it is what makes a bad barcode show.
			if (!this.barcode.validate() || this.fault) return;
			// A tap on Save leaves the Asset tag field focused: read what was typed there.
			void this.assetTag.commitTyped();
			// A press on Save closes the open tag picker, which hands its Tags over first.
			if (!(await this.form.whenTagsSettled(TAGS_WAIT_MS))) {
				this._error = 'Finish choosing the Tags first';
				return;
			}
			if (this.stopsForTag()) return;
			const found = await this.findDuplicates(signal);
			if (found.length > 0) {
				this.askDuplicates(found, 'save');
				return;
			}
			await this.write(signal);
		});
	}

	/** The typed tag was held or refused and is not on the form: no save without saying so. */
	private stopsForTag(): boolean {
		if (!this.assetTag.takeUnsaid()) return false;
		this._error = 'Check the Asset tag, then save again';
		this._tagStopped = true;
		return true;
	}

	/** Open the duplicate sheet. It needs an answer: an open camera closes, so it can be seen. */
	private askDuplicates(candidates: DuplicateCandidate[], origin: 'barcode' | 'save'): void {
		this._duplicates = { candidates, origin, barcode: this.form.field('barcode').value };
		cameraScan.close();
	}

	/** "It's a different item": close the sheet and carry on saving without asking again. */
	saveAnother(signal?: AbortSignal): Promise<void> {
		return this.attempt(() => {
			this._duplicates = null;
			return this.write(signal);
		});
	}

	/**
	 * "It's a different item" on the duplicate sheet: after a barcode match the lookup goes on (and
	 * Save's check will not show those items again for this draft); after Save's check the save does.
	 */
	async anotherOne(signal?: AbortSignal): Promise<void> {
		if (this._duplicates?.origin !== 'barcode') return this.saveAnother(signal);
		this.form.rejectDuplicates(this._duplicates.candidates.map((c) => c.id));
		this._duplicates = null;
		await this.barcode.run(this.form.field('barcode').value, { skipMatch: true });
	}

	/**
	 * Close the duplicate sheet and its checklist, and keep the draft as it is (Open it does this
	 * too). Not while the answer is being written.
	 */
	dismissDuplicates(): void {
		if (this.oneMore.busy || this.thisIsIt.applying) return;
		this._duplicates = null;
		this.advance = false;
		this.thisIsIt.close();
	}

	/**
	 * Clear, and the restored draft's Discard: a blank form with the same location. The toast's
	 * Undo brings everything back (photos, no new AI run) while the blank form is still blank.
	 */
	clear(): void {
		if (this._saving || this.phase !== 'form' || !this.hasContent) return;
		const form = this.form.snapshot();
		const photos = this.photos.snapshot();
		const options = {
			read: this.photos.readSnapshot(),
			primaryPending: this.photos.primaryPending,
		};
		this.newItem({ keepLocation: true });
		// A way in that waited for the draft applies to the blank form.
		if (this._pending) this.applyPending();
		const blank = JSON.stringify(this.form.snapshot());
		// A shot that waited for the next item is on the blank form already.
		const shots = this.photos.snapshot();
		const itemRun = this._itemRun;
		notify('Cleared', () => {
			const changed =
				this.photos.items.length !== shots.length ||
				this.photos.items.some((p, i) => p.file !== shots[i]) ||
				JSON.stringify(this.form.snapshot()) !== blank;
			if (itemRun !== this._itemRun || this.phase !== 'form' || changed) {
				showToast("Can't bring it back: the form is in use again", 'info');
				return;
			}
			// The shot goes back to waiting.
			if (shots.length > 0) this.next = shots;
			this.form.restore(form);
			this.photos.restore(photos, options);
			this.ai.settle();
		});
	}

	/** The saved item was deleted by the card's Undo: its draft is the form again. */
	private bringBack(name: string, added: CardAdditions): void {
		const { entered, next } = this;
		this.next = null;
		this.newItem();
		this.next = next;
		if (entered) {
			this.form.restore(entered.form);
			if (added.tag) {
				const { assetId, printed } = added.tag;
				this.form.set('assetTag', assetId, printed ? 'printed' : 'scan');
				this.form.setMoveFrom(null);
			}
			this.photos.restore([...entered.photos, ...added.photos], {
				primaryPending: entered.primaryPending,
				// The AI has not seen what the card added.
				read: [...entered.read, ...added.photos.map(() => false)],
			});
			this.ai.settle();
		}
		showToast(`Deleted ${name}. It is back on the form.`, 'success');
	}

	/** Discard: drop the draft, stored copy included. */
	discardDraft(): void {
		this._pending = null;
		this.newItem();
	}

	/**
	 * The one reset for a new item (Add another, Start new, Discard, a scan on the Saved card):
	 * nothing of the last one stays or arrives late.
	 */
	private newItem(options: { keepLocation?: boolean } = {}): void {
		this._itemRun++;
		void this.dropDraft();
		this.barcode.cancel();
		this.assetTag.cancel();
		this.printTag.cancel();
		this.ai.cancel();
		this.oneMore.cancel();
		this.thisIsIt.close();
		this.form.reset(options);
		this.photos.clear();
		if (this.next) this.photos.add(this.next);
		this.next = null;
		this.advance = false;
		this._photoTotal = 0;
		this._error = null;
		this._duplicates = null;
		this.savedCard.clear();
	}

	/**
	 * An Undo that only works while the item it is about is still on the form. One that takes back
	 * the product barcode the open duplicate sheet is about closes the sheet.
	 */
	private onThisItem(undo: () => void): () => void {
		const itemRun = this._itemRun;
		return () => {
			if (itemRun !== this._itemRun || this.phase !== 'form') {
				showToast('That item is no longer on the form', 'info');
				return;
			}
			undo();
			const asked = this._duplicates;
			if (asked && asked.barcode !== this.form.field('barcode').value) this.dismissDuplicates();
		};
	}

	private notify(message: string, undo?: () => void): void {
		notify(message, undo && this.onThisItem(undo));
	}

	private async findDuplicates(signal?: AbortSignal): Promise<DuplicateCandidate[]> {
		const text = (name: 'name' | 'serial' | 'barcode') => this.form.field(name).value.trim();
		const draft = { name: text('name'), serial: text('serial'), barcode: text('barcode') };
		try {
			const { candidates } = await items.likelyDuplicates(draft, signal);
			return candidates.filter((c) => !this.form.rejectedDuplicates.includes(c.id));
		} catch {
			return [];
		}
	}

	/**
	 * One call creates the item (all or nothing). The stored draft then turns into the item's
	 * marker plus the photos still to upload, the photos go up (primary first), and the hints
	 * are read for the confirmation. Photos that fail stay in the draft until Retry or discard.
	 * When another item was started meanwhile, the form and the draft are that one's: left alone.
	 */
	private async write(signal?: AbortSignal): Promise<void> {
		const location = this.form.location;
		if (!location) return;
		const itemRun = this._itemRun;
		const current = () => itemRun === this._itemRun;
		try {
			this.entered = {
				form: this.form.snapshot(),
				photos: this.photos.snapshot(),
				read: this.photos.readSnapshot(),
				primaryPending: this.photos.primaryPending,
			};
			const request = this.form.request();
			const result = await items.quickAdd(request, signal);
			// Without the ceiling Homebox's automatic number can look like a tag; it is none.
			const automatic = !request.assetId && printerSettings.state?.ceiling_warning === true;
			saveLastLocation(location.id);
			recordRecentTags(this.form.tags);
			const created: SavedItem = {
				id: result.item.id,
				name: result.item.name,
				path: location.path,
				assetId: automatic ? null : (result.item.assetId ?? null),
				problems: [],
				...(result.movedFrom && result.item.assetId
					? { movedFrom: { id: result.movedFrom.id, assetId: result.item.assetId } }
					: {}),
			};
			if (current()) {
				this._photoTotal = this.photos.items.length;
				await this.keepSavedDraft(created);
			}
			// The card's photo: the primary one, else the first that went up.
			const shown: Pick<SavedItem, 'photo'> = {};
			await this.uploadPhotos(created.id, signal, (file, primary) => {
				if (primary || !shown.photo) shown.photo = file;
			});
			refreshAfterItemWrite();
			if (!current()) return;
			const saved = { ...created, ...shown, ...(await this.readProblems(created.id, signal)) };
			if (!current()) return;
			await this.keepSavedDraft(saved);
			// What still runs was for the form that is saved now.
			this.barcode.cancel();
			this.assetTag.cancel();
			this.printTag.cancel();
			this.savedCard.show(saved);
		} catch (err) {
			if (!current()) return;
			this._error = errorMessage(err, 'Could not save the item');
			void this.flushDraft();
		}
	}

	/** Upload the photos still on the form to the saved item (primary first). */
	private uploadPhotos(
		itemId: string,
		signal: AbortSignal | undefined,
		uploaded: (file: File, primary: boolean) => void
	): Promise<number> {
		return this.photos.uploadTo(async (file, { primary }) => {
			await items.uploadAttachment(itemId, file, { signal, primary });
			uploaded(file, primary);
		});
	}

	private readProblems(
		itemId: string,
		signal?: AbortSignal
	): Promise<Pick<SavedItem, 'problems' | 'catchAll'>> {
		return items
			.problems(itemId, signal)
			.then((r) => ({ problems: r.problems, catchAll: r.catchAll ?? null }))
			.catch(() => ({ problems: [], catchAll: null }));
	}

	/** Confirmation's Retry: upload the photos that failed, then read the hints again. */
	async retryPhotos(signal?: AbortSignal): Promise<void> {
		const { saved } = this;
		if (!saved || this._saving || this.photos.items.length === 0) return;
		this._saving = true;
		let sent = false;
		try {
			await this.savedCard.own(saved.id, () =>
				this.uploadPhotos(saved.id, signal, (file, primary) => {
					sent = true;
					if (primary || !this.saved?.photo) this.savedCard.update(saved.id, { photo: file });
				})
			);
			if (sent) refreshAfterItemWrite();
			await this.savedCard.refreshHints(signal);
			// The tag may have changed meanwhile: keep what the card says now.
			if (this.saved?.id === saved.id) await this.keepSavedDraft(this.saved);
		} finally {
			this._saving = false;
			this.scanTask.settled({ saved: true });
		}
	}

	/** The question a preset way in asks while a draft waits: the draft, and the two answers. */
	get pendingChoice(): { draft: string; add: string; fresh: string } | null {
		const pending = this._pending;
		if (!pending) return null;
		const at = this.form.location;
		const name = this.form.field('name').value.trim() || 'no name yet';
		const draft = `Draft: ${name}${at ? ` (${at.path})` : ''}`;
		const path = pending.param === 'location' ? locationStore.pathOf(pending.value) : undefined;
		if (path === undefined) return { draft, add: 'Add to current draft', fresh: 'Start new' };
		const place = path.split(' › ').at(-1);
		return {
			draft,
			add: at?.id === pending.value ? 'Continue it' : `Move it to ${place}`,
			fresh: `Start new in ${place}`,
		};
	}

	/** A blank form with the same location (chip Last used); failed photos are let go. */
	addAnother(): void {
		this.newItem({ keepLocation: true });
		// A way in that arrived while the confirmation was up applies to the fresh form.
		if (this._pending) this.applyPending();
	}
}

/** The one Quick-add on this screen. */
export const quickAdd = new QuickAdd();
