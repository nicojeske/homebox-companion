/**
 * "This is it" (spec #42, ticket #113): the duplicate sheet's answer when the draft is an
 * existing item. `planLines` turns the draft and the existing item into one checklist of what
 * the draft can give it (each line ticked); `ThisIsIt.apply` writes the ticked lines (fields,
 * tag and move in one call through the item state service, then the photo uploads), toasts
 * with an Undo that puts it all back, and clears the draft. Nothing the existing item already
 * has is overwritten: the lines only offer what is empty there.
 */
import { items, type FromDraftBody, type StateChangeResult } from '$lib/api/items';
import { searchCounts } from '$lib/search/counts.svelte';
import { undoableToast } from '$lib/services/undoableToast';
import { showToast } from '$lib/stores/ui.svelte';
import type { DuplicateCandidate } from '$lib/api/items';
import type { ItemDetail } from '$lib/types';
import { isTagged } from '$lib/utils/assetId';
import { errorMessage } from '$lib/utils/errorMessage';
import { itemDetailWorkflow } from './item-detail.svelte';
import {
	FIELD_LABELS,
	FIELD_NAMES,
	type FieldName,
	type QuickAddForm,
} from './quickAddForm.svelte';
import type { QuickAddPhotos } from './quickAddPhotos.svelte';

/**
 * How long an uploaded photo is left alone before Undo deletes it: Homebox makes a thumbnail
 * for each upload, and deleting a photo before that can lock Homebox up (docs/homebox-api.md,
 * Photos). The API shows no thumbnail state, so Undo waits this long after the upload.
 */
export const THUMBNAIL_GRACE_MS = 3000;

export type LineKey = 'photos' | 'tag' | 'fields' | 'move';

export interface ThisIsItLine {
	key: LineKey;
	label: string;
	checked: boolean;
	/** What the line adds to the write (none for photos). */
	body: FromDraftBody;
}

/** The draft fields This is it can fill, in the order the line names them. */
const FILLABLE: {
	name: FieldName;
	label: string;
	key: keyof NonNullable<FromDraftBody['values']>;
}[] = [
	{ name: 'description', label: FIELD_LABELS.description, key: 'description' },
	{ name: 'manufacturer', label: FIELD_LABELS.manufacturer, key: 'manufacturer' },
	{ name: 'model', label: FIELD_LABELS.model, key: 'modelNumber' },
	{ name: 'serial', label: FIELD_LABELS.serial, key: 'serialNumber' },
	{ name: 'price', label: FIELD_LABELS.price, key: 'purchasePrice' },
	{ name: 'purchasedFrom', label: FIELD_LABELS.purchasedFrom, key: 'purchaseFrom' },
	{ name: 'notes', label: FIELD_LABELS.notes, key: 'notes' },
];

const blank = (text: string | number | null | undefined): boolean =>
	text === null || text === undefined || text === 0 || String(text).trim() === '';

function fieldsLine(form: QuickAddForm, item: ItemDetail): ThisIsItLine | null {
	const values: NonNullable<FromDraftBody['values']> = {};
	const names: string[] = [];
	for (const { name, label, key } of FILLABLE) {
		const text = form.field(name).value.trim();
		if (!text) continue;
		const current: string | number | null | undefined =
			key === 'modelNumber'
				? item.modelNumber
				: key === 'serialNumber'
					? item.serialNumber
					: key === 'purchasePrice'
						? item.purchasePrice
						: key === 'purchaseFrom'
							? item.purchaseFrom
							: item[key];
		if (!blank(current)) continue;
		if (key === 'purchasePrice') {
			const price = Number(text.replace(',', '.'));
			if (!Number.isFinite(price) || price <= 0) continue;
			values.purchasePrice = price;
		} else {
			values[key] = text;
		}
		names.push(label);
	}
	const body: FromDraftBody = {};
	if (names.length > 0) body.values = values;
	const barcode = form.field('barcode').value.trim();
	const barcodeNow = item.fields.find((f) => f.name === 'Barcode')?.textValue;
	if (barcode && blank(barcodeNow)) {
		body.barcode = barcode;
		names.push('Barcode');
	}
	if (names.length === 0) return null;
	return { key: 'fields', label: `Fill ${names.join(', ')}`, checked: true, body };
}

function moveLine(form: QuickAddForm, item: ItemDetail): ThisIsItLine | null {
	const location = form.location;
	if (!location) return null;
	const gone = item.state.status === 'gone';
	const lent = item.state.status === 'lent';
	const there = item.parent?.id === location.id;
	const body = { locationId: location.id };
	if (there) {
		return gone ? { key: 'move', label: 'Bring it back', checked: true, body } : null;
	}
	const label = gone
		? `Bring it back and move it to ${location.path}`
		: lent
			? `Mark returned and move it to ${location.path}`
			: `Move it to ${location.path}`;
	return { key: 'move', label, checked: true, body };
}

/** The checklist for a draft and the existing item it may be; empty when the draft has nothing to give. */
export function planLines(
	form: QuickAddForm,
	photoCount: number,
	item: ItemDetail
): ThisIsItLine[] {
	const lines: (ThisIsItLine | null)[] = [
		photoCount > 0
			? {
					key: 'photos',
					label: photoCount === 1 ? 'Add my photo' : `Add my ${photoCount} photos`,
					checked: true,
					body: {},
				}
			: null,
		(() => {
			const tag = form.field('assetTag').value.trim();
			return tag && !isTagged(item.assetId)
				? {
						key: 'tag' as const,
						label: `Put tag ${tag} on it`,
						checked: true,
						body: { assetId: tag },
					}
				: null;
		})(),
		fieldsLine(form, item),
		moveLine(form, item),
	];
	return lines.filter((line): line is ThisIsItLine => line !== null);
}

/** The ids in an upload's answer (the whole item) that were not there before. */
function newAttachmentIds(answer: unknown, known: string[]): string[] {
	const attachments = (answer as { attachments?: { id: string }[] } | null)?.attachments ?? [];
	const added = attachments.map((a) => a.id).filter((id) => !known.includes(id));
	known.push(...added);
	return added;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export class ThisIsIt {
	private _target = $state<DuplicateCandidate | null>(null);
	private _item = $state<ItemDetail | null>(null);
	private _lines = $state<ThisIsItLine[]>([]);
	private _loading = $state(false);
	private _applying = $state(false);
	private _error = $state<string | null>(null);

	constructor(
		private readonly form: QuickAddForm,
		private readonly photos: QuickAddPhotos,
		/** Clear the draft (the screen workflow's `discardDraft`). */
		private readonly discard: () => void
	) {}

	/** The checklist sheet is showing. */
	get open(): boolean {
		return this._target !== null && this._lines.length > 0;
	}
	/** The existing item being offered the draft. */
	get target(): DuplicateCandidate | null {
		return this._target;
	}
	get lines(): ThisIsItLine[] {
		return this._lines;
	}
	get loading(): boolean {
		return this._loading;
	}
	get applying(): boolean {
		return this._applying;
	}
	/** Why the last Update failed, shown in the sheet. */
	get error(): string | null {
		return this._error;
	}
	/** At least one line is ticked. */
	get anyTicked(): boolean {
		return this._lines.some((l) => l.checked);
	}

	/**
	 * Whether dropping the draft loses more than presets (the default location, the quantity 1):
	 * then Just open asks first.
	 */
	get draftHoldsMore(): boolean {
		const text = FIELD_NAMES.some((name) => {
			const value = this.form.field(name).value.trim();
			return value !== '' && !(name === 'quantity' && value === '1');
		});
		const place = this.form.location;
		const picked = place !== null && place.source !== 'lastUsed' && place.source !== 'locationPage';
		return text || picked || this.form.tags.length > 0 || this.photos.items.length > 0;
	}

	/**
	 * This is it on `candidate`: read the item and build the checklist. `'sheet'`: lines to tick;
	 * `'nothing'`: the draft has nothing to give (just open it); `'failed'`: the item could not be read.
	 */
	async begin(
		candidate: DuplicateCandidate,
		signal?: AbortSignal
	): Promise<'sheet' | 'nothing' | 'failed'> {
		if (this._loading) return 'failed';
		this._loading = true;
		this._error = null;
		try {
			const item = await items.get(candidate.id, signal);
			const lines = planLines(this.form, this.photos.items.length, item);
			if (lines.length === 0) return 'nothing';
			this._target = candidate;
			this._item = item;
			this._lines = lines;
			return 'sheet';
		} catch (err) {
			showToast(errorMessage(err, `Could not open ${candidate.name}`), 'error');
			return 'failed';
		} finally {
			this._loading = false;
		}
	}

	toggle(key: LineKey): void {
		const line = this._lines.find((l) => l.key === key);
		if (line) line.checked = !line.checked;
	}

	/** Close the checklist and keep the draft. */
	close(): void {
		this._target = null;
		this._item = null;
		this._lines = [];
		this._error = null;
	}

	/** The ticked lines' one write, or `null` when none of them writes. */
	private body(): FromDraftBody | null {
		const body: FromDraftBody = {};
		for (const line of this._lines) {
			if (!line.checked) continue;
			Object.assign(body, line.body, {
				values: { ...body.values, ...line.body.values },
			});
		}
		if (Object.keys(body.values ?? {}).length === 0) delete body.values;
		return Object.keys(body).length > 0 ? body : null;
	}

	/**
	 * Update and open: write the ticked lines, upload the photos, clear the draft and toast with
	 * an Undo. Returns whether it went through (the caller then opens the item); a refused write
	 * sets `error`, changes nothing and keeps the draft.
	 */
	async apply(signal?: AbortSignal): Promise<boolean> {
		const target = this._target;
		const item = this._item;
		if (!target || !item || this._applying) return false;
		this._applying = true;
		this._error = null;
		try {
			const body = this.body();
			let result: StateChangeResult | null = null;
			if (body) {
				try {
					result = await items.fromDraft(target.id, body, signal);
				} catch (err) {
					this._error = errorMessage(err, 'Could not update the item');
					return false;
				}
				void searchCounts.refresh();
			}
			const uploaded: { id: string; at: number }[] = [];
			let failed = 0;
			if (this._lines.find((l) => l.key === 'photos')?.checked) {
				const known = item.attachments.map((a) => a.id);
				failed = await this.photos.uploadTo(async (file) => {
					const answer = await items.uploadAttachment(target.id, file, { signal });
					const at = Date.now();
					newAttachmentIds(answer, known).forEach((id) => uploaded.push({ id, at }));
				});
			}
			const message = `Updated ${target.name} from your draft`;
			undoableToast(
				failed > 0
					? `${message}; ${failed} ${failed === 1 ? 'photo' : 'photos'} did not upload`
					: message,
				{
					run: () => this.undo(target.id, result, uploaded),
					undone: `Undone: ${message}`,
				}
			);
			this.close();
			this.discard();
			return true;
		} finally {
			this._applying = false;
		}
	}

	/** Put the write back, then delete the photos this added (after Homebox made their thumbnails). */
	private async undo(
		itemId: string,
		result: StateChangeResult | null,
		uploaded: { id: string; at: number }[]
	): Promise<void> {
		if (result) await items.undoState(itemId, result.undo);
		let failed = 0;
		for (const photo of uploaded) {
			await sleep(Math.max(0, photo.at + THUMBNAIL_GRACE_MS - Date.now()));
			try {
				await items.deleteAttachment(itemId, photo.id);
			} catch {
				failed += 1;
			}
		}
		void searchCounts.refresh();
		if (itemDetailWorkflow.item?.id === itemId) await itemDetailWorkflow.load(itemId);
		if (failed > 0) throw new Error(`${failed} of the photos could not be removed`);
	}
}
