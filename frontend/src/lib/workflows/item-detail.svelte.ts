/**
 * ItemDetailWorkflow — state management for the /items/[id] page ("Fix-it", spec #40).
 *
 * Owns the loaded item snapshot, its custom field definitions and the one inline row that is
 * open. There is no edit mode: every field is a row that edits in place (`openRow`, then
 * `saveRow` or `closeRow`). A save writes only that row's change (`rowChange` in
 * `$lib/utils/itemRows`) through `PUT /items/{id}`, the server's GET-merge-PUT, then reloads
 * the item. With no ETag/versioning in Homebox, two pages editing the same item can still
 * overwrite each other's field, but only that field.
 */
import {
	items as itemsApi,
	type GoneInput,
	type LendInput,
	type StateChangeResult,
} from '$lib/api/items';
import { ApiError } from '$lib/api/client';
import { itemFill } from '$lib/api/itemFill';
import {
	customFields as customFieldsApi,
	getConfig,
	type CustomFieldDefinition,
} from '$lib/api/settings';
import { dismissToast, showToast } from '$lib/stores/ui.svelte';
import { changeItemState, refreshAfterItemWrite } from '$lib/services/itemStateChange';
import { recordRecentTags } from '$lib/utils/recentTags';
import { tagStore } from '$lib/stores/tags.svelte';
import { createLogger } from '$lib/utils/logger';
import { itemRow, rowChange } from '$lib/utils/itemRows';
import {
	fillPhotoCount,
	openTagSuggestions,
	replacementRows,
	rowSuggestions,
	type RowSuggestions,
} from '$lib/utils/photoFill';
import { imageFiles, uploadErrorMessage } from '$lib/utils/photoUpload';
import { assetIdNumber, formatAssetId, isTagged } from '$lib/utils/assetId';
import {
	pairUp,
	tagPrint,
	TagPrintError,
	type TagPair,
	type TagPrintService,
} from './tagPrint.svelte';
import { printerSettings, type PrinterSettingsService } from './printerSettings.svelte';
import type { ItemDetail } from '$lib/types';

const log = createLogger({ prefix: 'ItemDetailWorkflow' });

/** "· spare " held together (non-breaking spaces), so a wrapped toast never splits it. */
const SPARE = '·\u00a0spare\u00a0';

/** How long the printed toast stays, so there is time to press Reprint last. */
const PRINTED_TOAST_MS = 10_000;

/** The open-row key of the Tag picker: it counts as the page's one open row. */
export const TAGS_ROW = 'tags';

/** "Suggest from photos": idle, the AI reading, done (suggestions may be empty), failed. */
export type FillStatus = 'idle' | 'running' | 'done' | 'failed';

/**
 * Crop & rotate on the item page (spec #183): fetching the photo, the editor open over the
 * viewer, or the edited copy being saved.
 */
export type CropStatus = 'idle' | 'loading' | 'editing' | 'saving';

/** Why the Fill link is disabled when the server has no LLM key. */
export const AI_UNAVAILABLE_REASON = 'AI is not set up. Add a model in Settings.';

export class ItemDetailWorkflow {
	readonly #tagPrint: Pick<TagPrintService, 'print' | 'reprintLastAction'>;
	readonly #printer: Pick<PrinterSettingsService, 'reserve'>;

	constructor(
		tagPrintService: Pick<TagPrintService, 'print' | 'reprintLastAction'> = tagPrint,
		printer: Pick<PrinterSettingsService, 'reserve'> = printerSettings
	) {
		this.#tagPrint = tagPrintService;
		this.#printer = printer;
	}

	// =========================================================================
	// STATE
	// =========================================================================

	private _item = $state<ItemDetail | null>(null);
	private _customFieldDefs = $state<CustomFieldDefinition[]>([]);
	/** The key of the one inline row being edited (see `$lib/utils/itemRows`), or null. */
	private _openRow = $state<string | null>(null);
	private _rowError = $state<string | null>(null);
	private _rowSaving = $state(false);

	private _isLoading = $state(false);
	private _isSaving = $state(false);
	private _stateChanging = $state(false);
	private _isPrinting = $state(false);
	private _error = $state<string | null>(null);

	// "Suggest from photos": suggestions only, kept until the page is left.
	private _fillStatus = $state<FillStatus>('idle');
	private _fillRows = $state<RowSuggestions>({});
	private _fillReplacements = $state<RowSuggestions>({});
	private _fillTags = $state<string[]>([]);
	private _fillPhotos = $state(0);
	private _fillInBlock = $state(false);
	private _aiUnavailable = $state<string | null>(null);
	private _fillAbort: AbortController | null = null;
	private _loadedId: string | null = null;

	/** Monotonic token to discard stale responses from superseded loads (e.g. rapid back/forward). */
	private _loadToken = 0;

	// =========================================================================
	// GETTERS
	// =========================================================================

	get item(): ItemDetail | null {
		return this._item;
	}

	get customFieldDefs(): CustomFieldDefinition[] {
		return this._customFieldDefs;
	}

	/** The key of the inline row that is open, or null. */
	get openRowKey(): string | null {
		return this._openRow;
	}

	/** Why the open row's last save was refused or failed; shown on the row. */
	get rowError(): string | null {
		return this._rowError;
	}

	/** The open row is being written. */
	get rowSaving(): boolean {
		return this._rowSaving;
	}

	/** Names of the app's custom field definitions (offered as "+" chips when empty). */
	get knownFieldNames(): string[] {
		return this._customFieldDefs.map((def) => def.name);
	}

	get fillStatus(): FillStatus {
		return this._fillStatus;
	}

	/** Photo fix: row key (`name` included) -> the AI's replacement for that filled field. */
	get fillReplacements(): RowSuggestions {
		return this._fillReplacements;
	}

	/** The last Photo fix was started from the Needs a look block, which then shows its result. */
	get fillInBlock(): boolean {
		return this._fillInBlock;
	}

	/** Photos the last Fill call looked at (for "Looking at 3 photos…"). */
	get fillPhotos(): number {
		return this._fillPhotos;
	}

	/** Offered values by row key; the page shows one only while its row is still empty. */
	get fillRows(): RowSuggestions {
		return this._fillRows;
	}

	/** Suggested Tag names the item does not carry yet. */
	get fillTags(): string[] {
		return this._item ? openTagSuggestions(this._fillTags, this._item) : [];
	}

	/** The reason AI is unavailable (no model configured), or null when it can run. */
	get aiUnavailable(): string | null {
		return this._aiUnavailable;
	}

	get isLoading(): boolean {
		return this._isLoading;
	}

	get isSaving(): boolean {
		return this._isSaving;
	}

	/** An item state change (Returned, Lend, Gone…) is being written. */
	get stateChanging(): boolean {
		return this._stateChanging;
	}

	/** A tag is being printed for this item. */
	get isPrinting(): boolean {
		return this._isPrinting;
	}

	/** Tagged is decided by the Asset ID alone (ADR 0002), never by a stored marker. */
	get isTagged(): boolean {
		return this._item !== null && isTagged(this._item.assetId);
	}

	get error(): string | null {
		return this._error;
	}

	// =========================================================================
	// LOAD
	// =========================================================================

	async load(itemId: string): Promise<void> {
		const token = ++this._loadToken;
		this.dismissUndoToastsNotFor(itemId);
		// Plain field, not `_item`: the page calls load from an $effect, which must not track state.
		if (this._loadedId !== itemId) this.clearFill();
		this._loadedId = itemId;
		this._isLoading = true;
		this._error = null;

		try {
			const [item, defs] = await Promise.all([
				itemsApi.get(itemId),
				customFieldsApi.list().catch((error) => {
					log.warn(
						'Failed to load custom field definitions, editor will show item fields only',
						error
					);
					return [] as CustomFieldDefinition[];
				}),
			]);

			if (token !== this._loadToken) return; // A newer load superseded this one

			this._item = item;
			this._customFieldDefs = defs;
			this._openRow = null;
			this._rowError = null;
		} catch (error) {
			if (token !== this._loadToken) return;
			log.error('Failed to load item', error);
			this._error = 'Failed to load item';
		} finally {
			if (token === this._loadToken) this._isLoading = false;
		}
	}

	/** The item changed elsewhere (a bulk run, its Undo): read it again; a failure only logs. */
	async reloadOpenItem(): Promise<void> {
		if (this._rowSaving || !this._item) return;
		await this.refresh().catch((error) => log.warn('Reloading the item failed', error));
	}

	/** Re-fetch the current item after a mutation (save/move/attachment change). */
	private async refresh(): Promise<void> {
		if (!this._item) return;
		this._item = await itemsApi.get(this._item.id);
	}

	// =========================================================================
	// INLINE ROWS
	// =========================================================================

	/** Open one row for editing; any other open row closes (its typing is dropped). */
	openRow(key: string): void {
		if (this._rowSaving) return;
		this._openRow = key;
		this._rowError = null;
	}

	/** Close the open row without saving (Esc, Cancel). */
	closeRow(): void {
		if (this._rowSaving) return;
		this._openRow = null;
		this._rowError = null;
	}

	/**
	 * Save what was typed into row `key`: refused values and failed writes stay on the row as
	 * `rowError`; an unchanged value just closes it. True once the row is saved (or unchanged).
	 */
	async saveRow(key: string, input: string): Promise<boolean> {
		const item = this._item;
		const row = item ? itemRow(item, key, this.knownFieldNames) : null;
		if (!item || !row || this._rowSaving) return false;

		const change = rowChange(row, input);
		if (change.kind === 'invalid') {
			this._rowError = change.error;
			return false;
		}
		if (change.kind === 'write') {
			this._rowSaving = true;
			this._rowError = null;
			try {
				await itemsApi.update(item.id, change.update);
			} catch (error) {
				log.error(`Failed to save ${row.label}`, error);
				// A refusal (an Asset ID held elsewhere, a bad Barcode) comes with the server's wording.
				const refused = error instanceof ApiError && error.status === 422;
				this._rowError = refused ? error.message : 'Could not save. Try again.';
				return false;
			} finally {
				this._rowSaving = false;
			}
			await this.refresh().catch((error) => log.warn('Reloading the item failed', error));
			// A renamed item may have left Vague names: Cleanup's counts and list read again.
			refreshAfterItemWrite();
		}
		if (this._openRow === key) this._openRow = null;
		this._rowError = null;
		return true;
	}

	/**
	 * Save the Tag picker's chip list: `tagIds` is the exact list (PUT /items/{id}, which sets it
	 * as is). An unchanged list just closes the picker. Failures stay on the row.
	 */
	async saveTags(ids: string[]): Promise<boolean> {
		const item = this._item;
		if (!item || this._rowSaving) return false;
		const before = item.tags.map((tag) => tag.id);
		const unchanged = ids.length === before.length && ids.every((id, i) => id === before[i]);
		if (!unchanged) {
			this._rowSaving = true;
			this._rowError = null;
			try {
				await itemsApi.update(item.id, { tagIds: ids });
				const added = ids.filter((id) => !before.includes(id));
				recordRecentTags(added.map((id) => ({ id, name: tagStore.getTagName(id) ?? '' })));
			} catch (error) {
				log.error('Failed to save tags', error);
				this._rowError = 'Could not save. Try again.';
				return false;
			} finally {
				this._rowSaving = false;
			}
			await this.refresh().catch((error) => log.warn('Reloading the item failed', error));
		}
		if (this._openRow === TAGS_ROW) this._openRow = null;
		this._rowError = null;
		return true;
	}

	/**
	 * Move tag here (or its Undo) wrote this item's Asset ID from the open asset ID edit: reload
	 * the item and close the edit, so the tag row shows what Homebox holds.
	 */
	async assetIdMoved(): Promise<void> {
		if (this._openRow === 'assetId') this.closeRow();
		try {
			await this.refresh();
		} catch (error) {
			log.warn('Could not reload the item after Move tag here', error);
		}
	}

	// =========================================================================
	// SUGGEST FROM PHOTOS
	// =========================================================================

	/** Ask the server whether AI can run; unknown (config unreachable) counts as available. */
	async checkAi(): Promise<void> {
		try {
			const config = await getConfig();
			this._aiUnavailable = config.llm_configured === false ? AI_UNAVAILABLE_REASON : null;
		} catch (error) {
			log.debug('Could not read the AI status', error);
		}
	}

	/**
	 * Read the item's photos and keep what the server offers (values for empty fields,
	 * replacements for filled ones). `inBlock`: started from the Needs a look block, which shows
	 * the result itself.
	 */
	async runFill(photoCount: number, inBlock = false): Promise<void> {
		const item = this._item;
		if (!item || this._fillStatus === 'running') return;
		this._fillAbort?.abort();
		const abort = (this._fillAbort = new AbortController());
		this._fillStatus = 'running';
		this._fillPhotos = photoCount;
		this._fillInBlock = inBlock;
		try {
			const result = await itemFill.fromPhotos(item.id, abort.signal);
			if (abort.signal.aborted) return;
			this._fillRows = rowSuggestions(result.suggestions);
			this._fillReplacements = replacementRows(result.replacements);
			this._fillTags = result.suggestions.tags;
			this._fillStatus = 'done';
		} catch (error) {
			if (abort.signal.aborted) return;
			log.error('Fill from photos failed', error);
			this._fillStatus = 'failed';
		}
	}

	/** True when the last run came back with nothing left to offer. */
	get fillEmpty(): boolean {
		return (
			this._fillStatus === 'done' &&
			Object.keys(this._fillRows).length === 0 &&
			Object.keys(this._fillReplacements).length === 0 &&
			this.fillTags.length === 0
		);
	}

	/** x on a pill: drop the offered value (the field stays empty). */
	dismissFill(key: string): void {
		this._fillRows = Object.fromEntries(Object.entries(this._fillRows).filter(([k]) => k !== key));
	}

	/** x on a replacement pill. */
	dismissReplacement(key: string): void {
		this._fillReplacements = Object.fromEntries(
			Object.entries(this._fillReplacements).filter(([k]) => k !== key)
		);
	}

	/** "Use" on a replacement: save that one field like an inline check; a refusal is a toast. */
	async useReplacement(key: string): Promise<boolean> {
		const value = this._fillReplacements[key];
		if (value === undefined) return false;
		const saved = await this.saveRow(key, value);
		if (saved) {
			this.dismissReplacement(key);
		} else {
			showToast(this._rowError ?? 'Could not save. Try again.', 'error');
			this._rowError = null;
		}
		return saved;
	}

	/** x on a suggested Tag. */
	dismissFillTag(name: string): void {
		this._fillTags = this._fillTags.filter((tag) => tag !== name);
	}

	/** "use" on a pill: save the value like an inline check; a refusal shows as a toast. */
	async useFill(key: string): Promise<boolean> {
		const value = this._fillRows[key];
		if (value === undefined) return false;
		const saved = await this.saveRow(key, value);
		if (saved) {
			this.dismissFill(key);
		} else {
			showToast(this._rowError ?? 'Could not save. Try again.', 'error');
			this._rowError = null;
		}
		return saved;
	}

	private clearFill(): void {
		this._fillAbort?.abort();
		this._fillAbort = null;
		this._fillStatus = 'idle';
		this._fillRows = {};
		this._fillReplacements = {};
		this._fillTags = [];
		this._fillPhotos = 0;
		this._fillInBlock = false;
	}

	// =========================================================================
	// ACTIONS
	// =========================================================================

	/** Delete the item permanently. Caller is responsible for navigating away on success. */
	async deleteItemPermanently(): Promise<boolean> {
		if (!this._item) return false;
		try {
			await itemsApi.delete(this._item.id);
			showToast('Item deleted', 'success');
			return true;
		} catch (error) {
			log.error('Failed to delete item', error);
			showToast('Failed to delete item', 'error');
			return false;
		}
	}

	// =========================================================================
	// ITEM STATE (spec #40, State changes)
	// =========================================================================

	/** Returned: the loan is over. The toast's Undo puts it back. */
	returned(): Promise<boolean> {
		return this.changeState((itemId) => itemsApi.returned(itemId));
	}

	/**
	 * Move (from the location picker): sets the location; a lent item's loan ends, a gone item
	 * comes back. The toast's Undo restores the location and the state.
	 */
	move(locationId: string): Promise<boolean> {
		return this.changeState((itemId) => itemsApi.move(itemId, locationId));
	}

	/** Gone (from the Gone sheet): ends any loan and archives the item. The toast's Undo takes it back. */
	markGone(input: GoneInput): Promise<boolean> {
		return this.changeState((itemId) => itemsApi.gone(itemId, input));
	}

	/** Not gone after all: back from gone. The toast's Undo makes it gone again. */
	notGone(): Promise<boolean> {
		return this.changeState((itemId) => itemsApi.notGone(itemId));
	}

	/**
	 * Lend (from the Lend sheet; Edit loan too): true when it was made (toast with Undo), else the
	 * reason for the sheet to show: the server's words for a refusal (4xx), plain words otherwise.
	 */
	async lend(input: LendInput): Promise<true | string> {
		const outcome = await this.runStateChange((itemId) => itemsApi.lend(itemId, input));
		if (outcome === 'done') return true;
		return outcome instanceof ApiError && outcome.status >= 400 && outcome.status < 500
			? outcome.message
			: 'Could not lend it. Try again.';
	}

	/**
	 * One item state change through the server's item state service, for the actions without a
	 * sheet to explain a failure: a refusal (409/422) toasts the server's words.
	 */
	private async changeState(
		change: (itemId: string) => Promise<StateChangeResult>
	): Promise<boolean> {
		const outcome = await this.runStateChange(change);
		if (outcome === 'done') return true;
		if (outcome === 'busy') return false;
		const refused =
			outcome instanceof ApiError && (outcome.status === 409 || outcome.status === 422);
		showToast(refused ? outcome.message : 'Could not save. Try again.', 'error');
		return false;
	}

	/**
	 * Make the change: reload the item, then the toast names the change with Undo
	 * (`changeItemState`). 'done' when made; 'busy' when nothing ran (no item, or another change
	 * is running); else what it failed with.
	 */
	private async runStateChange(
		change: (itemId: string) => Promise<StateChangeResult>
	): Promise<'done' | 'busy' | Error> {
		const item = this._item;
		if (!item || this._stateChanging) return 'busy';
		this._stateChanging = true;
		try {
			const { toastId } = await changeItemState(item.id, change, () => this.reloadIf(item.id));
			this.undoToasts.push({ itemId: item.id, toastId });
		} catch (error) {
			log.error('Item state change failed', error);
			return error instanceof Error ? error : new Error(String(error));
		} finally {
			this._stateChanging = false;
		}
		await this.reloadIf(item.id);
		return 'done';
	}

	/**
	 * The Undo toasts of state changes made here. Opening another item takes those of earlier
	 * items away: their Undo would act on an item no longer on screen. Leaving the page keeps them.
	 */
	private undoToasts: { itemId: string; toastId: number }[] = [];

	private dismissUndoToastsNotFor(itemId: string): void {
		for (const toast of this.undoToasts) {
			if (toast.itemId !== itemId) dismissToast(toast.toastId);
		}
		this.undoToasts = this.undoToasts.filter((toast) => toast.itemId === itemId);
	}

	/** Reload after a write to `itemId`, if the page still shows that item; a failure only logs. */
	private async reloadIf(itemId: string): Promise<void> {
		if (this._item?.id !== itemId) return;
		await this.refresh().catch((error) => log.warn('Reloading the item failed', error));
	}

	// =========================================================================
	// TAG PRINTING
	// =========================================================================

	/**
	 * One-tap tag button: Print tag (the Not tagged fix's Print 001-xxx) when untagged, Reprint tag when
	 * it is tagged. Call it straight from the click (the printer picker needs the user's gesture).
	 */
	async printTag(): Promise<boolean> {
		return this.isTagged ? this.reprintTag() : this.printNewTag();
	}

	/**
	 * Print tag: reserve two numbers, print them as one row (the item's tag and a spare), and only
	 * once the job went out write the first number to the item. A failed print writes nothing; its
	 * toast's Reprint last retries with the same numbers and writes them once they printed.
	 */
	private printNewTag(): Promise<boolean> {
		const item = this._item;
		if (!item) return Promise.resolve(false);
		return this.runPrint(
			() => this.#printer.reserve(2).then(pairUp),
			async ([own, spare]) => {
				const assetId = formatAssetId(own);
				try {
					await itemsApi.update(item.id, { assetId });
				} catch (error) {
					log.error('Failed to write the Asset ID after printing', error);
					const refused = error instanceof ApiError && error.status === 422;
					showToast(
						`Printed ${assetId}, but it was not saved to the item: ${refused ? error.message : 'the update failed'}`,
						'error',
						PRINTED_TOAST_MS,
						{ action: this.#tagPrint.reprintLastAction() }
					);
					return false;
				}
				// The number is on the item now; a failed reload only leaves the page a step behind.
				if (this._item?.id === item.id) {
					await this.refresh().catch((error) => log.warn('Reloading the item failed', error));
				}
				// Tagged now: it leaves Not tagged in Cleanup's counts and lists.
				refreshAfterItemWrite();
				this.toastPrinted(`Printed ${assetId} for this item ${SPARE}${formatAssetId(spare)}`);
				return true;
			}
		);
	}

	/**
	 * Reprint tag: reserve one number for the spare partner and print the item's own number beside
	 * it. Nothing is written to the item.
	 */
	private reprintTag(): Promise<boolean> {
		const own = assetIdNumber(this._item?.assetId);
		return this.runPrint(
			() => this.#printer.reserve(1).then(([spare]): TagPair[] => [[own, spare]]),
			async ([, spare]) => {
				this.toastPrinted(`Printed ${formatAssetId(own)} again ${SPARE}${formatAssetId(spare)}`);
				return true;
			}
		);
	}

	/**
	 * Print one row for this item, then `printed` with its pair. A failure toast's Reprint last
	 * runs the same again with the same numbers.
	 */
	private async runPrint(
		pairs: () => Promise<TagPair[]>,
		printed: (pair: TagPair) => Promise<boolean>
	): Promise<boolean> {
		if (!this._item || this._isPrinting) return false;
		this._isPrinting = true;
		try {
			const run = await this.#tagPrint.print(pairs(), {
				retry: (same) => void this.runPrint(() => Promise.resolve(same), printed),
			});
			return await printed(run.pairs[0]);
		} catch (error) {
			// The pipeline already toasted the failure (numbers and Reprint last).
			if (!(error instanceof TagPrintError)) this.reportPrintFailure(error);
			return false;
		} finally {
			this._isPrinting = false;
		}
	}

	private toastPrinted(message: string): void {
		showToast(message, 'success', PRINTED_TOAST_MS, {
			action: this.#tagPrint.reprintLastAction(),
		});
	}

	private reportPrintFailure(error: unknown): void {
		log.error('Tag printing failed', error);
		showToast('Printing failed', 'error');
	}

	// =========================================================================
	// ATTACHMENTS
	// =========================================================================

	private _photosUploading = $state(false);
	private _photoError = $state<string | null>(null);

	/** Photos from the strip's + tile, a drop or a paste are being uploaded. */
	get photosUploading(): boolean {
		return this._photosUploading;
	}

	/** Why the last photo could not be added; shown on the photo strip. */
	get photoError(): string | null {
		return this._photoError;
	}

	/**
	 * Add photos to the item, one after another, through the server's upload (which compresses
	 * large photos to the configured image quality). The item reloads after each, so the strip
	 * shows it at once. Files that are not images are left out; the first failure stops and its
	 * reason goes to `photoError`. True when every image was added. `photoFix`: also run the Photo fix
	 * on the first photo of an item without photos (only the No photo fix asks for it).
	 */
	async addPhotos(files: Iterable<File>, opts: { photoFix?: boolean } = {}): Promise<boolean> {
		if (!this._item || this._photosUploading) return false;
		const { images } = imageFiles(files);
		if (images.length === 0) {
			this._photoError = 'Only photos can be added.';
			return false;
		}
		const wasBare = fillPhotoCount(this._item) === 0;
		this._photosUploading = true;
		this._photoError = null;
		try {
			for (const image of images) {
				await itemsApi.uploadAttachment(this._item.id, image);
				await this.refresh().catch((error) => log.warn('Reloading the item failed', error));
			}
			refreshAfterItemWrite();
			// Only a fix asks for the Photo fix (the No photo fix's Take/Add photo): nothing is
			// enriched on its own, so a photo added from the strip, dropped or pasted is just a photo.
			if (opts.photoFix && wasBare && this._item && this._aiUnavailable === null) {
				void this.runFill(fillPhotoCount(this._item), true);
			}
			return true;
		} catch (error) {
			log.error('Failed to upload a photo', error);
			this._photoError = uploadErrorMessage(error);
			return false;
		} finally {
			this._photosUploading = false;
		}
	}

	private _photoReplacing = $state(false);

	/** A photo is being replaced by its edited copy (Crop & rotate's Save). */
	get photoReplacing(): boolean {
		return this._photoReplacing;
	}

	/**
	 * Crop & rotate's Save (spec #183): upload the edited copy, make it primary when the original
	 * was, then delete the original, and re-read the item. A failed upload leaves the original
	 * (error toast); a failure after it leaves both photos and the toast says so. One at a time.
	 * Returns the copy's ID (also when the original could not be removed), null when nothing was
	 * added.
	 */
	async replacePhoto(attachmentId: string, file: File): Promise<string | null> {
		const item = this._item;
		const original = item?.attachments.find((a) => a.id === attachmentId);
		if (!item || !original || this._photoReplacing || this._photosUploading) return null;
		const before = item.attachments.map((a) => a.id);
		this._photoReplacing = true;
		try {
			try {
				await itemsApi.uploadAttachment(item.id, file);
			} catch (error) {
				log.error('Failed to upload the edited photo', error);
				showToast("Couldn't save the edited photo. The original is unchanged.", 'error');
				return null;
			}
			let copyId: string | null = null;
			/** What the toast names when a step after the upload fails. */
			let step = 'remove the original';
			try {
				// Homebox's upload answer doesn't name the new attachment: it is the one not there before.
				const uploaded = await itemsApi.get(item.id);
				copyId = uploaded.attachments.find((a) => !before.includes(a.id))?.id ?? null;
				if (!copyId) throw new Error('The edited copy is not on the item');
				if (original.primary) {
					step = 'make it the primary photo';
					await itemsApi.setPrimaryAttachment(item.id, copyId, true);
					step = 'remove the original';
				}
				await itemsApi.deleteAttachment(item.id, attachmentId);
			} catch (error) {
				log.error(`Failed to ${step} after saving the edited photo`, error);
				showToast(
					`Saved the edited photo, but couldn't ${step}. Both are on the item now.`,
					'error'
				);
			}
			await this.reloadIf(item.id);
			refreshAfterItemWrite();
			return copyId;
		} finally {
			this._photoReplacing = false;
		}
	}

	// =========================================================================
	// CROP & ROTATE
	// =========================================================================

	/** The photo in Crop & rotate; its original file once fetched (the editor is open). */
	private _crop = $state.raw<{ id: string; file: File | null } | null>(null);

	/** How far Crop & rotate got: fetching the photo, the editor open, or the copy saving. */
	get cropStatus(): CropStatus {
		if (this._photoReplacing) return 'saving';
		if (!this._crop) return 'idle';
		return this._crop.file ? 'editing' : 'loading';
	}

	/** The photo being fetched for, or open in, the editor. */
	get cropPhotoId(): string | null {
		return this._crop?.id ?? null;
	}

	/** The photo's original file for the editor; null until fetched. */
	get cropFile(): File | null {
		return this._crop?.file ?? null;
	}

	/**
	 * Open Crop & rotate on a photo: fetch its original file (not the viewer's downscaled
	 * rendition), named by its title. One at a time; a failed fetch says so and leaves it.
	 */
	async startCrop(attachmentId: string): Promise<void> {
		const item = this._item;
		const photo = item?.attachments.find((a) => a.id === attachmentId);
		if (!item || !photo || this.cropStatus !== 'idle') return;
		const crop = { id: attachmentId, file: null };
		this._crop = crop;
		try {
			const blob = await itemsApi.getAttachmentBlob(item.id, attachmentId);
			if (this._crop !== crop) return; // cancelled meanwhile
			const file = new File([blob], photo.title || 'photo.jpg', {
				type: blob.type || photo.mimeType || 'image/jpeg',
			});
			this._crop = { id: attachmentId, file };
		} catch (error) {
			if (this._crop !== crop) return;
			log.error(`Failed to fetch photo ${attachmentId} for Crop & rotate`, error);
			this._crop = null;
			showToast("Couldn't open the photo. Try again.", 'error');
		}
	}

	/** Leave Crop & rotate (Cancel, Esc, or stepping away while the photo is still coming). */
	cancelCrop(): void {
		this._crop = null;
	}

	/**
	 * The editor's Save: it closes and the copy replaces the photo (`replacePhoto`; meanwhile
	 * `cropStatus` is saving). Returns the copy's ID, null when nothing was added.
	 */
	async saveCrop(file: File): Promise<string | null> {
		const id = this._crop?.file ? this._crop.id : null;
		this._crop = null;
		return id ? this.replacePhoto(id, file) : null;
	}

	async setPrimaryAttachment(attachmentId: string): Promise<boolean> {
		if (!this._item) return false;
		try {
			await itemsApi.setPrimaryAttachment(this._item.id, attachmentId, true);
			await this.refresh();
			return true;
		} catch (error) {
			log.error('Failed to set primary attachment', error);
			showToast('Failed to set primary photo', 'error');
			return false;
		}
	}

	/**
	 * Delete a photo. Homebox leaves an item without a primary photo when the primary one goes,
	 * so the next photo (upload order) becomes primary and the card keeps a photo.
	 */
	async deleteAttachment(attachmentId: string): Promise<boolean> {
		if (!this._item) return false;
		const { id, attachments } = this._item;
		const wasPrimary = attachments.some((a) => a.id === attachmentId && a.primary);
		const next = attachments.find((a) => a.id !== attachmentId && a.type === 'photo');
		try {
			await itemsApi.deleteAttachment(id, attachmentId);
			if (wasPrimary && next) await itemsApi.setPrimaryAttachment(id, next.id, true);
			await this.refresh();
			return true;
		} catch (error) {
			log.error('Failed to delete attachment', error);
			showToast('Failed to delete photo', 'error');
			return false;
		}
	}

	// =========================================================================
	// RESET
	// =========================================================================

	/** Clear all state — call when leaving the detail page. */
	reset(): void {
		this._loadToken++; // Invalidate any in-flight load
		this.clearFill();
		this._loadedId = null;
		this._item = null;
		this._customFieldDefs = [];
		this._openRow = null;
		this._rowError = null;
		this._rowSaving = false;
		this._photoError = null;
		this._crop = null;
		this._isLoading = false;
		this._isSaving = false;
		this._stateChanging = false;
		this._error = null;
	}
}

// =============================================================================
// SINGLETON EXPORT
// =============================================================================

export const itemDetailWorkflow = new ItemDetailWorkflow();
