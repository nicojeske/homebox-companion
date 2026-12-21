/**
 * ItemDetailWorkflow — state management for the /items/[id] detail/edit page.
 *
 * Owns the loaded item snapshot, its custom field definitions, and the
 * view/edit mode. The editable draft itself is page-local `$state` (synced
 * from `item` + `customFieldDefs` via `draftFromItem()` when edit mode
 * starts) — the same pattern the review page uses for `editedItem` — so the
 * shared form components' `bind:` props never mutate workflow state
 * directly; `save()` takes the draft as a parameter and diffs it itself.
 *
 * `save()` sends only the fields that actually changed (`diffItem`). With no
 * ETag/versioning support in Homebox, the fetch-then-merge PUT means two open
 * edit sessions on the same item can still clobber each other, but diffing
 * shrinks the window to genuinely conflicting fields rather than the whole
 * record.
 */
import { items as itemsApi } from '$lib/api/items';
import { ApiError } from '$lib/api/client';
import { customFields as customFieldsApi, type CustomFieldDefinition } from '$lib/api/settings';
import { showToast } from '$lib/stores/ui.svelte';
import { createLogger } from '$lib/utils/logger';
import { diffItem, type ItemDraft } from '$lib/utils/itemDiff';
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

export type ItemDetailMode = 'view' | 'edit';

/** "· spare " held together (non-breaking spaces), so a wrapped toast never splits it. */
const SPARE = '·\u00a0spare\u00a0';

/** How long the printed toast stays, so there is time to press Reprint last. */
const PRINTED_TOAST_MS = 10_000;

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
	private _mode = $state<ItemDetailMode>('view');

	private _isLoading = $state(false);
	private _isSaving = $state(false);
	private _isPrinting = $state(false);
	private _error = $state<string | null>(null);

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

	get mode(): ItemDetailMode {
		return this._mode;
	}

	get isLoading(): boolean {
		return this._isLoading;
	}

	get isSaving(): boolean {
		return this._isSaving;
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
			this._mode = 'view';
		} catch (error) {
			if (token !== this._loadToken) return;
			log.error('Failed to load item', error);
			this._error = 'Failed to load item';
		} finally {
			if (token === this._loadToken) this._isLoading = false;
		}
	}

	/** Re-fetch the current item after a mutation (save/move/attachment change). */
	private async refresh(): Promise<void> {
		if (!this._item) return;
		this._item = await itemsApi.get(this._item.id);
	}

	// =========================================================================
	// EDIT MODE
	// =========================================================================

	startEdit(): void {
		if (!this._item) return;
		this._mode = 'edit';
	}

	cancelEdit(): void {
		this._mode = 'view';
	}

	/**
	 * Move tag here (or its Undo) wrote this item's Asset ID while it is being edited: reload it,
	 * so the page and a cancelled edit show what Homebox holds. The draft is left alone.
	 */
	async assetIdMoved(): Promise<void> {
		try {
			await this.refresh();
		} catch (error) {
			log.warn('Could not reload the item after Move tag here', error);
		}
	}

	/** Diff `draft` against the loaded snapshot and PUT only what changed. */
	async save(draft: ItemDraft): Promise<boolean> {
		if (!this._item) return false;

		const changes = diffItem(this._item, draft);
		if (Object.keys(changes).length === 0) {
			this._mode = 'view';
			return true;
		}

		this._isSaving = true;
		this._error = null;
		try {
			await itemsApi.update(this._item.id, changes);
			await this.refresh();
			this._mode = 'view';
			showToast('Item saved', 'success');
			return true;
		} catch (error) {
			log.error('Failed to save item', error);
			// A refused Asset ID (422) comes with the server's own wording.
			const refused = error instanceof ApiError && error.status === 422;
			const message = refused ? error.message : 'Failed to save item';
			this._error = message;
			showToast(message, 'error');
			return false;
		} finally {
			this._isSaving = false;
		}
	}

	// =========================================================================
	// ACTIONS
	// =========================================================================

	/** Move to a different location — the same single-field PUT relocateWorkflow makes. */
	async moveTo(locationId: string | null, locationName?: string): Promise<boolean> {
		if (!this._item) return false;

		this._isSaving = true;
		this._error = null;
		try {
			await itemsApi.update(this._item.id, { locationId });
			await this.refresh();
			showToast(locationName ? `Moved to ${locationName}` : 'Item moved', 'success');
			return true;
		} catch (error) {
			log.error('Failed to move item', error);
			showToast('Failed to move item', 'error');
			return false;
		} finally {
			this._isSaving = false;
		}
	}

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
	// TAG PRINTING
	// =========================================================================

	/**
	 * The item page's one-tap tag button: Print tag when the item is untagged, Reprint tag when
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

	async uploadAttachment(file: File): Promise<boolean> {
		if (!this._item) return false;
		try {
			await itemsApi.uploadAttachment(this._item.id, file);
			await this.refresh();
			return true;
		} catch (error) {
			log.error('Failed to upload attachment', error);
			showToast('Failed to upload photo', 'error');
			return false;
		}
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

	async deleteAttachment(attachmentId: string): Promise<boolean> {
		if (!this._item) return false;
		try {
			await itemsApi.deleteAttachment(this._item.id, attachmentId);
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
		this._item = null;
		this._customFieldDefs = [];
		this._mode = 'view';
		this._isLoading = false;
		this._isSaving = false;
		this._error = null;
	}
}

// =============================================================================
// SINGLETON EXPORT
// =============================================================================

export const itemDetailWorkflow = new ItemDetailWorkflow();
