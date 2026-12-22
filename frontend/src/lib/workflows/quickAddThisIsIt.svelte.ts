/**
 * "Update this item" (spec #42, ticket #113): the duplicate sheet's answer when the draft is an
 * existing item. `planLines` turns the draft and the existing item into one checklist of what
 * the draft can give it (each line ticked); `ThisIsIt.apply` writes the ticked lines (fields,
 * tag and move in one call through the item state service, then the photo uploads), toasts
 * with an Undo that puts it all back, and clears the draft. Nothing the existing item already
 * has is overwritten: the lines only offer what is empty there. `choose`, `justOpen` and
 * `confirmOpen` hold the view's decisions: checklist, open at once, or ask before dropping the draft.
 */
import { items, type FromDraftBody, type StateChangeResult } from '$lib/api/items';
import { refreshAfterItemWrite } from '$lib/services/itemStateChange';
import { undoableToast } from '$lib/services/undoableToast';
import { showToast } from '$lib/stores/ui.svelte';
import type { DuplicateCandidate } from '$lib/api/items';
import type { ItemDetail } from '$lib/types';
import { isTagged } from '$lib/utils/assetId';
import { errorMessage } from '$lib/utils/errorMessage';
import { itemDetailWorkflow } from './item-detail.svelte';
import {
	DRAFT_VALUE_FIELDS,
	FIELD_LABELS,
	FIELD_NAMES,
	type QuickAddForm,
} from './quickAddForm.svelte';
import type { QuickAddPhotos } from './quickAddPhotos.svelte';

/**
 * Undo deletes the photos Update this item uploaded, but only once Homebox has made each one's
 * thumbnail: deleting a photo before that can lock Homebox up (docs/homebox-api.md, Photos). The
 * item detail says it (`attachments[].hasThumbnail`), so Undo asks every `THUMBNAIL_POLL_MS` and
 * gives up on a photo after `THUMBNAIL_WAIT_MS` (it is then left in place and reported).
 */
export const THUMBNAIL_POLL_MS = 1000;
export const THUMBNAIL_WAIT_MS = 30_000;

export type LineKey = 'photos' | 'tag' | 'fields' | 'move';

/** What a Move line does to the item: the words differ, a later reader (Left out) needs the kind. */
export type MoveKind = 'bringBack' | 'bringBackAndMove' | 'returnAndMove' | 'move';

export interface ThisIsItLine {
	key: LineKey;
	label: string;
	checked: boolean;
	/** What the line adds to the write (none for photos). */
	body: FromDraftBody;
	/** The Move line's kind. */
	move?: MoveKind;
	/** The photos line: how many photos it adds. */
	count?: number;
	/** The fields line: the names it fills. */
	filled?: string[];
}

const blank = (text: string | number | null | undefined): boolean =>
	text === null || text === undefined || text === 0 || String(text).trim() === '';

function fieldsLine(form: QuickAddForm, item: ItemDetail): ThisIsItLine | null {
	const values: NonNullable<FromDraftBody['values']> = {};
	const names: string[] = [];
	for (const { name, key } of DRAFT_VALUE_FIELDS) {
		const label = FIELD_LABELS[name];
		const text = form.field(name).value.trim();
		if (!text) continue;
		// The item detail names these keys as the draft does.
		if (!blank(item[key])) continue;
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
	return { key: 'fields', label: `Fill ${names.join(', ')}`, checked: true, body, filled: names };
}

/** How the checklist words its Move line: Quick-add names the path, a shelf card says "here". */
export interface PlanOptions {
	here?: boolean;
}

function moveLine(
	form: QuickAddForm,
	item: ItemDetail,
	options: PlanOptions = {}
): ThisIsItLine | null {
	const location = form.location;
	if (!location) return null;
	const gone = item.state.status === 'gone';
	const lent = item.state.status === 'lent';
	const there = item.parent?.id === location.id;
	const body = { locationId: location.id };
	if (there) {
		return gone
			? { key: 'move', label: 'Bring it back', checked: true, body, move: 'bringBack' }
			: null;
	}
	const where = options.here ? 'here' : `to ${location.path}`;
	const label = gone
		? `Bring it back and move it ${where}`
		: lent
			? `Mark returned and move it ${where}`
			: `Move it ${where}`;
	const move: MoveKind = gone ? 'bringBackAndMove' : lent ? 'returnAndMove' : 'move';
	return { key: 'move', label, checked: true, body, move };
}

/** The checklist for a draft and the existing item it may be; empty when the draft has nothing to give. */
export function planLines(
	form: QuickAddForm,
	photoCount: number,
	item: ItemDetail,
	options: PlanOptions = {}
): ThisIsItLine[] {
	const lines: (ThisIsItLine | null)[] = [
		photoCount > 0
			? {
					key: 'photos',
					label: photoCount === 1 ? 'Add my photo' : `Add my ${photoCount} photos`,
					checked: true,
					body: {},
					count: photoCount,
				}
			: null,
		(() => {
			const tag = form.field('assetTag').value.trim();
			// A tag still held elsewhere (Move tag here is pending) cannot go on this item.
			return tag && !form.moveFrom && !isTagged(item.assetId)
				? {
						key: 'tag' as const,
						label: `Put tag ${tag} on it`,
						checked: true,
						body: { assetId: tag },
					}
				: null;
		})(),
		fieldsLine(form, item),
		moveLine(form, item, options),
	];
	return lines.filter((line): line is ThisIsItLine => line !== null);
}

/** The ticked lines' one write body, or `null` when none of them writes. */
export function fromDraftBodyOf(lines: readonly ThisIsItLine[]): FromDraftBody | null {
	const body: FromDraftBody = {};
	for (const line of lines) {
		if (!line.checked) continue;
		Object.assign(body, line.body, {
			values: { ...body.values, ...line.body.values },
		});
	}
	if (Object.keys(body.values ?? {}).length === 0) delete body.values;
	return Object.keys(body).length > 0 ? body : null;
}

/**
 * The write part of Update this item, without toasts or Undo (Quick-add's `apply` and Submit all's
 * update path both use it): the ticked lines through the item state service in one call.
 * Resolves `null` when no line writes; throws what the server refused.
 */
export async function writeLines(
	itemId: string,
	lines: readonly ThisIsItLine[],
	signal?: AbortSignal
): Promise<StateChangeResult | null> {
	const body = fromDraftBodyOf(lines);
	return body ? items.fromDraft(itemId, body, signal) : null;
}

/** The ids in an upload's answer (the whole item) that were not there before. */
function newAttachmentIds(answer: unknown, known: string[]): string[] {
	const attachments = (answer as { attachments?: { id: string }[] } | null)?.attachments ?? [];
	const added = attachments.map((a) => a.id).filter((id) => !known.includes(id));
	known.push(...added);
	return added;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Whether the photo may be deleted: it has its thumbnail, or it is no longer on the item. */
async function thumbnailReady(itemId: string, attachmentId: string): Promise<boolean> {
	const deadline = Date.now() + THUMBNAIL_WAIT_MS;
	for (;;) {
		try {
			const attachment = (await items.get(itemId)).attachments.find((a) => a.id === attachmentId);
			if (!attachment || attachment.hasThumbnail) return true;
		} catch {
			// A failed read is asked again until the deadline.
		}
		if (Date.now() >= deadline) return false;
		await sleep(THUMBNAIL_POLL_MS);
	}
}

export class ThisIsIt {
	private _target = $state<DuplicateCandidate | null>(null);
	private _item = $state<ItemDetail | null>(null);
	private _lines = $state<ThisIsItLine[]>([]);
	private _loading = $state(false);
	private _applying = $state(false);
	private _error = $state<string | null>(null);
	private _confirming = $state<DuplicateCandidate | null>(null);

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
	 * then Open it asks first.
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
	 * Update this item on `candidate`: read the item and build the checklist. `'sheet'`: lines to tick;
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

	/** The Open it question is up: the existing item that opens once it is answered. */
	get confirming(): DuplicateCandidate | null {
		return this._confirming;
	}

	/**
	 * What Update this item does on `candidate`: `'checklist'` (lines to tick), `'open'` (nothing to
	 * give and the draft holds only presets: it is dropped, open the item), `'confirm'` (nothing
	 * to give but the draft holds more: `confirming` asks first) or `'failed'`.
	 */
	async choose(
		candidate: DuplicateCandidate,
		signal?: AbortSignal
	): Promise<'checklist' | 'open' | 'confirm' | 'failed'> {
		const outcome = await this.begin(candidate, signal);
		if (outcome === 'sheet') return 'checklist';
		if (outcome === 'failed') return 'failed';
		if (this.draftHoldsMore) {
			this._confirming = candidate;
			return 'confirm';
		}
		this.discard();
		return 'open';
	}

	/** Open it (the sheet's or the checklist's button): ask before the draft is dropped. */
	justOpen(candidate: DuplicateCandidate): void {
		this.close();
		this._confirming = candidate;
	}

	/** The question was answered yes: drop the draft; returns the item to open. */
	confirmOpen(): string | null {
		const target = this._confirming;
		this._confirming = null;
		if (!target) return null;
		this.discard();
		return target.id;
	}

	cancelConfirm(): void {
		this._confirming = null;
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
			let result: StateChangeResult | null = null;
			try {
				result = await writeLines(target.id, this._lines, signal);
			} catch (err) {
				this._error = errorMessage(err, 'Could not update the item');
				return false;
			}
			if (result) refreshAfterItemWrite();
			const uploaded: string[] = [];
			let failed = 0;
			if (this._lines.find((l) => l.key === 'photos')?.checked) {
				const known = item.attachments.map((a) => a.id);
				// The existing item keeps its own primary photo.
				failed = await this.photos.uploadTo(
					async (file, { primary }) => {
						const answer = await items.uploadAttachment(target.id, file, { signal, primary });
						newAttachmentIds(answer, known).forEach((id) => uploaded.push(id));
					},
					{ claimPrimary: false }
				);
				if (uploaded.length > 0) refreshAfterItemWrite();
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
		uploaded: string[]
	): Promise<void> {
		if (result) await items.undoState(itemId, result.undo);
		let failed = 0;
		for (const id of uploaded) {
			try {
				if (!(await thumbnailReady(itemId, id))) throw new Error('no thumbnail yet');
				await items.deleteAttachment(itemId, id);
			} catch {
				failed += 1;
			}
		}
		refreshAfterItemWrite();
		if (itemDetailWorkflow.item?.id === itemId) await itemDetailWorkflow.load(itemId);
		if (failed > 0) throw new Error(`${failed} of the photos could not be removed`);
	}
}
