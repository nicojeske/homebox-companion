/**
 * The Quick-add screen's workflow (spec #42): opening with presets and a location default, the
 * duplicate check, the one-call save with its photo uploads, the confirmation, Add another, the
 * draft kept on this device and This is it. The form's fields live in `QuickAddForm`; its parts
 * (photos, AI, barcode, scans, asset tag, print) hang on this class; pages call these methods and
 * read the getters.
 */
import { entities } from '$lib/api/entities';
import { items, type DuplicateCandidate, type ItemProblem } from '$lib/api/items';
import { scanRouter } from '$lib/scan/scanRouter.svelte';
import { idbDraftStore, type DraftStore, type SavedMarker } from '$lib/services/quickAddDraftStore';
import { UNDO_TOAST_MS } from '$lib/services/undoableToast';
import { locationStore } from '$lib/stores/locations.svelte';
import { tagStore } from '$lib/stores/tags.svelte';
import { showToast } from '$lib/stores/ui.svelte';
import type { DetectedItem } from '$lib/types';
import { errorMessage } from '$lib/utils/errorMessage';
import { defaultLocation, loadLastLocation, saveLastLocation } from '$lib/utils/quickAddLocation';
import { untrack } from 'svelte';
import { printerSettings } from './printerSettings.svelte';
import { QuickAddAi } from './quickAddAi.svelte';
import { QuickAddAssetTag } from './quickAddAssetTag.svelte';
import { QuickAddBarcode } from './quickAddBarcode.svelte';
import { QuickAddForm } from './quickAddForm.svelte';
import { QuickAddPhotos } from './quickAddPhotos.svelte';
import { PRESETS, type AppliedPreset, type PendingPreset } from './quickAddPresets';
import { QuickAddPrintTag } from './quickAddPrintTag.svelte';
import { QuickAddScan, QUICK_ADD_HANDLES } from './quickAddScan.svelte';
import { ThisIsIt } from './quickAddThisIsIt.svelte';
import { tagPrint } from './tagPrint.svelte';

/** How long typing pauses before the draft is written. */
const DRAFT_DEBOUNCE_MS = 600;

/** How long Save waits for the open tag picker to hand over its Tags. */
const TAGS_WAIT_MS = 3000;

/** The save bar's "Draft saved on this device" is real: what the stored draft is doing. */
export type DraftStatus = 'none' | 'saving' | 'saved' | 'failed';

/** A toast naming what a scan replaced, with Undo when it can be taken back. */
function notify(message: string, undo?: () => void): void {
	showToast(
		message,
		'success',
		UNDO_TOAST_MS,
		undo ? { action: { label: 'Undo', run: undo } } : undefined
	);
}

/** The confirmation card's content. */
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

export class QuickAdd {
	readonly form = new QuickAddForm();
	/** Product barcode lookup: the exact match, then UPCitemdb (#114). */
	readonly barcode = new QuickAddBarcode(
		this.form,
		(found) => {
			this._duplicates = { candidates: found, origin: 'barcode' };
		},
		(message, undo) => notify(message, undo)
	);
	/** The photos on the form; they upload after the item is created. */
	readonly photos = new QuickAddPhotos();
	/** The photo AI: looks at the photos whenever one is added or removed (#115). */
	readonly ai = new QuickAddAi(this.form, this.photos, {
		onAnswer: (item) => void this.offerAiTags(item),
	});
	/** "This is it" on a likely duplicate: the checklist of what the draft gives the existing item. */
	readonly thisIsIt = new ThisIsIt(this.form, this.photos, () => this.discardDraft());
	/** The Asset tag field's rules: spare, held (Move tag here), refused (#118). */
	readonly assetTag = new QuickAddAssetTag(this.form, {
		holdersOf: (id) => entities.holdersOf(id),
		nextTag: async () => {
			await printerSettings.ensureLoaded();
			return printerSettings.state?.next_tag_number ?? null;
		},
		notify: (message, undo) => notify(message, undo),
	});
	/** Print tag beside the Asset tag field (#119). */
	readonly printTag = new QuickAddPrintTag(this.form, {
		reserve: (count) => printerSettings.reserve(count),
		print: (pairs, options) => tagPrint.print(pairs, options),
		reprintLastAction: () => tagPrint.reprintLastAction(),
		notify: (message, action) => showToast(message, 'success', UNDO_TOAST_MS, { action }),
	});
	/** What a scanned location, product barcode or asset tag does to the form (#117, #118). */
	readonly scan = new QuickAddScan(this.form, this.barcode, {
		assetTag: this.assetTag,
		lookups: { get: (id) => entities.get(id), holdersOf: (id) => entities.holdersOf(id) },
		pathOf: (id) => locationStore.pathOf(id),
		notify: (message, undo) => notify(message, undo),
	});
	private _scanning = $state(false);
	private _phase = $state<'form' | 'saved'>('form');
	private _saving = $state(false);
	private _error = $state<string | null>(null);
	private _saved = $state<SavedItem | null>(null);
	/** The open duplicate sheet: its candidates and what asked (a barcode match or Save's check). */
	private _duplicates = $state<{
		candidates: DuplicateCandidate[];
		origin: 'barcode' | 'save';
	} | null>(null);
	private _photoTotal = $state(0);
	private _draftStatus = $state<DraftStatus>('none');
	private _draftRestored = $state(false);
	private _pending = $state<PendingPreset | null>(null);
	private draftTimer: ReturnType<typeof setTimeout> | undefined;
	/** Bumped when the draft is dropped, so a write still in flight does not report afterwards. */
	private draftEpoch = 0;

	constructor(private readonly draftStore: DraftStore = idbDraftStore) {}

	get phase(): 'form' | 'saved' {
		return this._phase;
	}
	get saving(): boolean {
		return this._saving;
	}
	/** The save bar's error, until the next try. */
	get error(): string | null {
		return this._error;
	}
	get saved(): SavedItem | null {
		return this._saved;
	}

	/** The likely duplicates the duplicate sheet shows; empty when the sheet is closed. */
	get duplicates(): DuplicateCandidate[] {
		return this._duplicates?.candidates ?? [];
	}
	/** How many photos the saved item was given to upload, and how many still wait for a retry. */
	get photoSummary(): { total: number; failed: number } {
		return { total: this._photoTotal, failed: this.photos.items.length };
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
			onCode: (code) => {
				// The confirmation card is not a form: a scan there would fill a form nobody sees.
				if (this._phase === 'saved') {
					showToast('Tap Add another to scan the next item', 'info');
					return false;
				}
				return this.scan.onCode(code);
			},
		});
		this._scanning = true;
		return () => {
			unregister();
			this._scanning = false;
		};
	}

	/**
	 * Load the stored draft into the form and photos. Resolves true when there was one. A draft
	 * whose item was already created comes back as the confirmation with its failed photos.
	 */
	async restoreDraft(): Promise<boolean> {
		// A form already filled in this session is newer than anything stored.
		if (!this.form.isEmpty || this.photos.items.length > 0) return false;
		const draft = await this.draftStore.load();
		if (!draft) return false;
		this.form.restore(draft.form);
		this.photos.restore(draft.photos, { primaryPending: draft.saved?.primaryPending });
		this._draftStatus = 'saved';
		if (draft.saved) {
			const { id, name, path, assetId } = draft.saved;
			this._saved = { id, name, path, assetId, problems: [] };
			this._photoTotal = draft.photos.length;
			this._phase = 'saved';
			void this.readProblems(id).then((read) => {
				if (this._saved?.id === id) this._saved = { ...this._saved, ...read };
			});
		} else {
			this._draftRestored = true;
		}
		return true;
	}

	/**
	 * Keep the stored draft in step with the form and photos: writes after typing pauses,
	 * removes it when the form is empty again. Start it after `restoreDraft`. Returns the stop function.
	 */
	watchDraft(debounceMs = DRAFT_DEBOUNCE_MS): () => void {
		let first = true;
		return $effect.root(() => {
			$effect(() => {
				// Reading the snapshots is what subscribes this effect to every piece of state.
				this.form.snapshot();
				const files = this.photos.snapshot();
				const empty = this.form.isEmpty && files.length === 0;
				const showingCard = this._phase === 'saved';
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
		return this.ai.watch(() => !this._saving && this._phase === 'form');
	}

	/** Write the draft now (the tab is going to the background). */
	async flushDraft(): Promise<void> {
		clearTimeout(this.draftTimer);
		// Saving and the confirmation own the stored draft (`keepSavedDraft`).
		if (this._saving || this._phase === 'saved') return;
		if (this.form.isEmpty && this.photos.items.length === 0) return;
		const epoch = this.draftEpoch;
		const ok = await this.draftStore.save({
			form: this.form.snapshot(),
			photos: this.photos.snapshot(),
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

	/** The AI's Tags (#116): existing ones by id, new ones by name; the form decides chip or offer. */
	private async offerAiTags(
		item: DetectedItem & { suggested_tags?: string[] | null }
	): Promise<void> {
		const known = await tagStore.fetchTags().catch(() => tagStore.tags);
		const names = [
			...(item.tag_ids ?? []).flatMap((id) => known.find((t) => t.id === id)?.name ?? []),
			...(item.suggested_tags ?? []),
		];
		this.form.offerAiTags(names, known);
	}

	/**
	 * Start with what the way in knows (`?location=<id>`, `?barcode=`, `?tag=`; see
	 * `quickAddPresets.ts`). On an empty form each preset applies at once; while a draft exists
	 * the first usable one waits as `pendingPreset` for Add to current draft / Start new. Then
	 * the Location falls back to the last one used on this device (chip Last used). Call once the
	 * location tree is loaded, after `restoreDraft`.
	 */
	open(params: Record<string, string | null | undefined>): void {
		const ctx = { pathOf: (id: string) => locationStore.pathOf(id) };
		const given = PRESETS.flatMap((preset) => {
			const value = params[preset.param];
			return value && preset.accepts(value, ctx) ? [{ preset, value }] : [];
		});
		if (given.length > 0 && !this.form.isEmpty) {
			this._pending = { param: given[0].preset.param, value: given[0].value };
		} else {
			for (const { preset, value } of given) {
				preset.apply(this.form, value, ctx);
				this.afterPreset(preset.param);
			}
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
		return { message, undo: () => this.form.restore(before) };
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
		if (this._saving || !this.form.canSave || !this.form.location) return;
		this._saving = true;
		this._error = null;
		try {
			await task();
		} finally {
			this._saving = false;
		}
	}

	/**
	 * Save: first ask for likely duplicates (name, serial, barcode); any found open the duplicate
	 * sheet (`duplicates`) and nothing is written. A failing check never blocks the save. A typed
	 * Product barcode that is no barcode, or a tag picker that stays open, stops it with a reason.
	 */
	save(signal?: AbortSignal): Promise<void> {
		return this.attempt(async () => {
			if (!this.barcode.validate()) {
				this._error = 'Fix the Product barcode first';
				return;
			}
			// A press on Save closes the open tag picker, which hands its Tags over first.
			if (!(await this.form.whenTagsSettled(TAGS_WAIT_MS))) {
				this._error = 'Finish choosing the Tags first';
				return;
			}
			const found = await this.findDuplicates(signal);
			if (found.length > 0) {
				this._duplicates = { candidates: found, origin: 'save' };
				return;
			}
			await this.write(signal);
		});
	}

	/** "It's another one": close the sheet and carry on saving without asking again. */
	saveAnother(signal?: AbortSignal): Promise<void> {
		return this.attempt(() => {
			this._duplicates = null;
			return this.write(signal);
		});
	}

	/**
	 * "It's another one" on the duplicate sheet: after a barcode match the lookup goes on (and
	 * Save's check will not show those items again for this draft); after Save's check the save does.
	 */
	async anotherOne(signal?: AbortSignal): Promise<void> {
		if (this._duplicates?.origin !== 'barcode') return this.saveAnother(signal);
		this.form.rejectDuplicates(this._duplicates.candidates.map((c) => c.id));
		this._duplicates = null;
		await this.barcode.run(this.form.field('barcode').value, { skipMatch: true });
	}

	/** Close the duplicate sheet and keep the draft as it is. */
	dismissDuplicates(): void {
		this._duplicates = null;
	}

	/** Just open or Discard: drop the draft, stored copy included (the view confirms first). */
	discardDraft(): void {
		void this.dropDraft();
		this._pending = null;
		this._duplicates = null;
		this._error = null;
		this.form.reset();
		this.photos.clear();
		this._photoTotal = 0;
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
	 */
	private async write(signal?: AbortSignal): Promise<void> {
		const location = this.form.location;
		if (!location) return;
		try {
			const result = await items.quickAdd(this.form.request(), signal);
			saveLastLocation(location.id);
			const created: SavedItem = {
				id: result.item.id,
				name: result.item.name,
				path: location.path,
				assetId: result.item.assetId ?? null,
				problems: [],
			};
			this._photoTotal = this.photos.items.length;
			await this.keepSavedDraft(created);
			await this.uploadPhotos(created.id, signal);
			const saved = { ...created, ...(await this.readProblems(created.id, signal)) };
			await this.keepSavedDraft(saved);
			this._saved = saved;
			this._phase = 'saved';
		} catch (err) {
			this._error = errorMessage(err, 'Could not save the item');
			void this.flushDraft();
		}
	}

	/** Upload the photos still on the form to the saved item (primary first). */
	private uploadPhotos(itemId: string, signal?: AbortSignal): Promise<number> {
		return this.photos.uploadTo((file, { primary }) =>
			items.uploadAttachment(itemId, file, { signal, primary })
		);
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
		const saved = this._saved;
		if (!saved || this._saving || this.photos.items.length === 0) return;
		this._saving = true;
		try {
			await this.uploadPhotos(saved.id, signal);
			this._saved = { ...saved, ...(await this.readProblems(saved.id, signal)) };
			await this.keepSavedDraft(saved);
		} finally {
			this._saving = false;
		}
	}

	/** A blank form with the same location (chip Last used); failed photos are let go. */
	addAnother(): void {
		void this.dropDraft();
		this.form.reset({ keepLocation: true });
		this.photos.clear();
		this._photoTotal = 0;
		this._saved = null;
		this._error = null;
		this._duplicates = null;
		this._draftRestored = false;
		this._phase = 'form';
		// A way in that arrived while the confirmation was up applies to the fresh form.
		if (this._pending) this.applyPending();
	}
}

/** The one Quick-add on this screen. */
export const quickAdd = new QuickAdd();
