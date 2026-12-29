/**
 * The shelf scan's card form (spec #46, #173): Quick-add's form for one card on Review. A
 * per-card session with what the fields need (`FieldsSession`) and none of Quick-add's draft,
 * save, presets or duplicate sheet. Edits go to the card as they are made (`commit`, the
 * session's debounced save); photos are the session's Blobs, mapped to `File`s while the form is
 * open. Photo AI is Quick-add's (`QuickAddAi`) over the card's photos; a several-things card
 * sends its current name and description along as context.
 *
 * Crop & rotate on a several-things card's shelf photo is remembered (`crops`, #207: the copy
 * stands for it, reopening starts from the last crop, Use whole photo puts it back). Tell the AI
 * (`tellAi`, #174) is `/correct` with the card's photos, fields and note; one answer fills or
 * replaces the fields not typed, several split the card.
 *
 * `onCode` is what Review hands the codes to while the form is open; `printTag` reserves a number
 * that shows on the card and is written at Submit all.
 *
 * Leaving is `finish` (wait for Tags and photos, store) then `close`: whatever still runs for the
 * card stops there, so nothing lands late, on this card or on the next one opened.
 */
import { entities } from '$lib/api/entities';
import { cameraResult, tellScan } from '$lib/scan/camera/cameraResult.svelte';
import type { FieldsSession, PhotoCrops } from '$lib/components/quick-add/fieldsSession';
import { splitCards, replaceCard } from '$lib/shelf/cardSplit';
import { isAdded, numberHolder, placeOf } from '$lib/shelf/numbers';
import type { ShelfCardCrop, ShelfCardRecord, ShelfPlace } from '$lib/services/shelfSessionStore';
import { UNDO_TOAST_MS, notify } from '$lib/services/undoableToast';
import type { TaskOutcome } from '$lib/scan/router.svelte';
import { locationStore } from '$lib/stores/locations.svelte';
import { dismissToast, showToast } from '$lib/stores/ui.svelte';
import { createLogger } from '$lib/utils/logger';
import { revokeObjectUrl } from '$lib/utils/objectUrl';
import type { ScannedCode } from '$lib/utils/scanCode';
import { untrack } from 'svelte';
import { SvelteMap } from 'svelte/reactivity';
import { readNextTag } from '$lib/scan/lookup';
import { printerSettings } from './printerSettings.svelte';
import { QuickAddAi, filledCustomFields, offerAiTags, type TellResult } from './quickAddAi.svelte';
import { QuickAddAssetTag } from './quickAddAssetTag.svelte';
import { QuickAddBarcode } from './quickAddBarcode.svelte';
import { QuickAddForm, type FormSnapshot } from './quickAddForm.svelte';
import { QuickAddPhotos } from './quickAddPhotos.svelte';
import { QuickAddPrintTag } from './quickAddPrintTag.svelte';
import { QuickAddScan } from './quickAddScan.svelte';
import { shelfSession, type ShelfSession } from './shelfSession.svelte';
import { tagPrint } from './tagPrint.svelte';

const log = createLogger({ prefix: 'ShelfCardForm' });

/** How long Done waits for the open tag picker to hand over its Tags. */
const TAGS_WAIT_MS = 3000;

export interface CardFormDeps {
	/** The card as stored, as plain data. */
	card: ShelfCardRecord;
	/** What the card is about: a several-things card's AI runs get its name as context. */
	kind: 'one' | 'several';
	/** The shelf location: where a card whose Location was cleared goes back to. */
	shelf(): ShelfPlace | null;
	photos: {
		load(id: string): Promise<Blob | null>;
		add(blob: Blob): Promise<string>;
		/** Drop photos the card owned (close-ups it was given), never the tile's. */
		remove(ids: string[]): Promise<void>;
		/** The card added this one (it is no tile's photo). */
		owns(id: string): boolean;
	};
	/** The tile's shelf photo of a several-things card: what a remembered crop is of; null on a one-thing card. */
	shelfPhotoId?: string | null;
	/** Write part of the card back to the session (`crop: null` clears the crop). */
	commit(patch: {
		form?: FormSnapshot;
		photoIds?: string[];
		crop?: ShelfCardCrop | null;
		customFields?: Record<string, string>;
	}): void;
	/** Another tile or card of the session holds the number, as words ("card 4"); null otherwise. */
	heldInSession?(assetId: string): string | null;
	/** Replace the card in the list by these cards (Tell the AI answered with several items). */
	split?(cards: ShelfCardRecord[]): void;
}

export class CardFormSession implements FieldsSession {
	readonly form = new QuickAddForm();
	readonly photos = new QuickAddPhotos();
	readonly barcode = new QuickAddBarcode(
		this.form,
		// The card's duplicate line re-reads on a barcode change (shelfDuplicates), not from here.
		() => {},
		(message, undo) => this.notify(message, undo)
	);
	readonly ai = new QuickAddAi(this.form, this.photos, {
		onAnswer: (item, signal) => offerAiTags(this.form, item, signal),
		context: () => this.aiContext(),
	});
	readonly assetTag = new QuickAddAssetTag(this.form, {
		holdersOf: (id) => entities.holdersOf(id),
		nextTag: readNextTag,
		heldInSession: (assetId) => this.deps.heldInSession?.(assetId) ?? null,
		notify: (message, undo) => this.notify(message, undo),
	});
	private readonly scan = new QuickAddScan(this.form, this.barcode, {
		assetTag: this.assetTag,
		lookups: { get: (id) => entities.get(id), holdersOf: (id) => entities.holdersOf(id) },
		pathOf: (id) => locationStore.pathOf(id),
		notify: (message, undo) => this.notify(message, undo),
		show: (result) => cameraResult.show(result),
	});
	/** Print tag (#179), Quick-add's: reserves a pair, the number shows on the card, written at Submit all. */
	readonly printTag = new QuickAddPrintTag(this.form, {
		reserve: (count) => printerSettings.reserve(count),
		print: (pairs, options) => tagPrint.print(pairs, options),
		reprintLastAction: () => tagPrint.reprintLastAction(),
		printed: () => this.assetTag.clearNotice(),
		notify: (message, action) => showToast(message, 'success', UNDO_TOAST_MS, { action }),
	});

	/** The word the fields use for what writes the card: "moves from Drill on Submit all". */
	readonly writeWord = 'Submit all';

	private _ready = $state(false);
	/** The session id of each File on the form. */
	private readonly ids = new WeakMap<File, string>();
	/** And back, to forget the id of a photo whose Blob was dropped. */
	private readonly files = new SvelteMap<string, File>();
	/** A removed crop, so its Undo gets the record back too. */
	private removedCrop: { file: File; crop: ShelfCardCrop } | null = null;
	private readonly adding = new SvelteMap<File, Promise<string>>();
	/** The photo ids the card holds in the session now. */
	private committed: string[];
	private syncRun = 0;
	private syncing: Promise<void> = Promise.resolve();
	private _crop = $state.raw<ShelfCardCrop | null>(null);
	/** The crop the card holds in the session now. */
	private committedCrop: ShelfCardCrop | null;
	/** The photo on the form that is the crop. */
	private cropFile = $state.raw<File | null>(null);
	private _gone = false;
	private closed = false;
	private stopWatching: (() => void) | null = null;
	/** The newest toast whose Undo puts this form back. */
	private undoToast: number | undefined;
	/** The card's custom field values as they are now (`deps.card` is how it was opened). */
	private custom: Record<string, string>;

	constructor(private readonly deps: CardFormDeps) {
		this.custom = { ...deps.card.customFields };
		this.committed = [...deps.card.photoIds];
		this.committedCrop = this._crop = deps.card.crop ?? null;
	}

	/** The card's form and photos are loaded: the sheet can show. */
	get ready(): boolean {
		return this._ready;
	}

	/** Tell the AI split the card: it is no longer on the list. */
	get gone(): boolean {
		return this._gone;
	}

	/** Open and keep the card in step, unless it is left before its photos are read. */
	async start(): Promise<void> {
		await this.open();
		if (!this.closed) this.watch();
	}

	/** Put the stored card into the form and read its photos. Resolves when it can show. */
	async open(): Promise<void> {
		this.form.restore(this.deps.card.form);
		this.keepLocation();
		const files: File[] = [];
		for (const id of this.deps.card.photoIds) {
			const blob = await this.deps.photos.load(id);
			if (!blob) continue;
			const file =
				blob instanceof File
					? blob
					: new File([blob], `${id}.jpg`, { type: blob.type || 'image/jpeg' });
			this.remember(file, id);
			files.push(file);
			if (this._crop?.photoId === id) this.cropFile = file;
		}
		this.photos.restore(files);
		// The photos are the ones the card was read from: opening it is no reason to look again.
		this.ai.settle();
		this._ready = true;
	}

	/** A card whose Location was cleared goes back to the shelf's. */
	private keepLocation(): void {
		const shelf = this.deps.shelf();
		if (!this.form.location && shelf) this.form.setLocation(shelf, null);
	}

	/**
	 * Keep the card in step with the form and the photo AI running on added or removed photos.
	 * Start it once `open` resolved. Returns the stop function.
	 */
	watch(): () => void {
		const stopAi = this.ai.watch(() => true);
		const stop = $effect.root(() => {
			$effect(() => {
				if (!this.form.location) untrack(() => this.keepLocation());
			});
			let first = true;
			$effect(() => {
				const form = this.form.snapshot();
				if (first) {
					first = false;
					return;
				}
				untrack(() => this.deps.commit({ form }));
			});
			let seen = '';
			$effect(() => {
				const key = this.photos.items.map((p) => p.id).join(',');
				if (key === seen) return;
				seen = key;
				untrack(() => void this.syncPhotos());
			});
		});
		return (this.stopWatching = () => {
			stop();
			stopAi();
		});
	}

	private notify(message: string, undo?: () => void): void {
		if (this.closed) return;
		const id = notify(message, undo);
		if (undo) this.undoToast = id;
	}

	/** A code scanned while the form is open. */
	async onCode(code: ScannedCode): Promise<TaskOutcome> {
		const found = await this.scan.classify(code);
		if (this.closed) {
			tellScan('That card is closed: scan again', 'warning');
			return false;
		}
		return this.scan.apply(found);
	}

	/**
	 * Before leaving: wait for the tag picker and the photos in flight, store the form. A name is
	 * not needed; without one the card needs a look on the list.
	 */
	async finish(): Promise<void> {
		// A card Tell the AI split is gone from the list: nothing to store.
		if (this._gone) return;
		// A tap on Next or Done leaves the Asset tag field focused: read what was typed there.
		void this.assetTag.commitTyped();
		await this.form.whenTagsSettled(TAGS_WAIT_MS);
		this.sayDroppedTag();
		this.keepLocation();
		this.deps.commit({ form: this.form.snapshot() });
		// Left while its photos were still being read: the card has them, the form does not.
		if (this._ready) await this.syncPhotos();
	}

	/** The sheet goes, and with it the field's notice: a typed tag that did not go on is said. */
	private sayDroppedTag(): void {
		const notice = this.assetTag.takeUnsaid();
		const { checking } = this.assetTag;
		if (!notice && !checking) return;
		const why = !notice
			? `checking ${checking} took too long`
			: notice.kind === 'held'
				? `${notice.assetId} is already on ${notice.holder.name}`
				: notice.message;
		const name = this.form.field('name').value.trim() || 'the card';
		showToast(`Tag not set on ${name}: ${why}`, 'warning');
	}

	/** The form is left (after `finish`): everything still running for it stops. */
	close(): void {
		if (this.closed) return;
		// What changed since `finish` stored it.
		if (!this._gone) this.deps.commit({ form: this.form.snapshot() });
		this.closed = true;
		this.stopWatching?.();
		this.ai.cancel();
		this.barcode.cancel();
		this.assetTag.cancel();
		this.printTag.cancel();
		// Its Undo would put back a form that is no longer the card's.
		if (this.undoToast !== undefined) dismissToast(this.undoToast);
		this.photos.dropUndo();
		for (const { file } of this.photos.items) revokeObjectUrl(file);
	}

	/** Context for the AI on a several-things card: which of the things in the photos it is about. */
	private aiContext(): string | undefined {
		if (this.deps.kind !== 'several') return undefined;
		const name = this.form.field('name').value.trim();
		if (!name) return undefined;
		const description = this.form.field('description').value.trim();
		return (
			`The photos show several things. This card is about the item called "${name}" in these photos` +
			(description ? ` (${description}).` : '.')
		);
	}

	/** Store the photos the card now holds (new files into the blob store) and drop what it let go. */
	private syncPhotos(): Promise<void> {
		const run = ++this.syncRun;
		// One failed link must not wedge the chain: tell the person and let the next change run.
		this.syncing = this.syncing
			.then(() => this.runSync(run))
			.catch((error) => {
				log.error('Storing the card photos failed', error);
				showToast("Couldn't save the photos on this device", 'error');
			});
		return this.syncing;
	}

	private async runSync(run: number): Promise<void> {
		const files = this.photos.items.map((p) => p.file);
		await Promise.all(files.map((file) => this.idOf(file)));
		// A newer change follows: it stores the state that counts.
		if (run !== this.syncRun) return;
		const ids = files.flatMap((file) => this.ids.get(file) ?? []);
		const crop = this.cropChange(files);
		const same =
			ids.length === this.committed.length && ids.every((id, i) => id === this.committed[i]);
		if (same && !('crop' in crop)) return;
		const dropped = this.committed.filter((id) => !ids.includes(id) && this.deps.photos.owns(id));
		this.committed = ids;
		this.deps.commit({ photoIds: ids, ...crop });
		// An Undo may bring the file back: its Blob is gone, so it is stored anew.
		for (const id of dropped) {
			const file = this.files.get(id);
			if (file) this.ids.delete(file);
		}
		if (dropped.length > 0) await this.deps.photos.remove(dropped).catch(() => {});
	}

	/**
	 * Keep the crop record in step with the photos: it learns the cropped photo's id once the
	 * session stored it and goes when that photo was removed. Returns the change to commit.
	 */
	private cropChange(files: File[]): { crop?: ShelfCardCrop | null } {
		if (this.removedCrop && files.includes(this.removedCrop.file)) {
			this.cropFile = this.removedCrop.file;
			this._crop = { ...this.removedCrop.crop, photoId: null };
			this.removedCrop = null;
		}
		if (this._crop && !(this.cropFile && files.includes(this.cropFile))) {
			if (this.cropFile) this.removedCrop = { file: this.cropFile, crop: this._crop };
			this.forgetCrop();
		}
		const photoId = this.cropFile ? this.ids.get(this.cropFile) : undefined;
		if (this._crop && photoId && photoId !== this._crop.photoId)
			this._crop = { ...this._crop, photoId };
		if (this._crop === this.committedCrop) return {};
		this.committedCrop = this._crop;
		return { crop: this._crop };
	}

	private forgetCrop(): void {
		this._crop = null;
		this.cropFile = null;
	}

	/**
	 * The remembered crop of a several-things card's shelf photo (`PhotoCrops`); null on a
	 * one-thing card. Any other photo of the card is cropped like Quick-add's.
	 */
	get crops(): PhotoCrops | null {
		return this.deps.kind === 'several' && this.deps.shelfPhotoId ? this.shelfCrops : null;
	}

	private readonly shelfCrops: PhotoCrops = {
		isCrop: (photo) => this._crop !== null && photo.file === this.cropFile,
		source: async (photo) => {
			if (!this.shelfCrops.isCrop(photo)) return { file: photo.file, edit: null };
			const edit = this._crop?.edit ?? null;
			const file = await this.wholePhoto();
			return file && { file, edit };
		},
		save: (photo, file, edit) => {
			const isShelfPhoto = this.ids.get(photo.file) === this.deps.shelfPhotoId;
			const originalId = this.shelfCrops.isCrop(photo)
				? this._crop?.originalId
				: isShelfPhoto
					? this.deps.shelfPhotoId
					: null;
			const id = this.photos.replace(photo.id, file);
			if (id && originalId) {
				this.cropFile = file;
				this._crop = { originalId, photoId: null, edit };
			}
			void this.syncPhotos();
			return id;
		},
		useWhole: async (photo) => {
			const whole = await this.wholePhoto();
			if (!whole || !this.shelfCrops.isCrop(photo)) return null;
			const id = this.photos.replace(photo.id, whole);
			if (id) this.forgetCrop();
			void this.syncPhotos();
			return id;
		},
	};

	/** The shelf photo the crop was made from. */
	private async wholePhoto(): Promise<File | null> {
		const id = this._crop?.originalId;
		const blob = id ? await this.deps.photos.load(id) : null;
		if (!id || !blob) return null;
		const file = new File([blob], `${id}.jpg`, { type: blob.type || 'image/jpeg' });
		this.remember(file, id);
		return file;
	}

	/**
	 * Tell the AI (#174): `/correct` with the card's photos, fields and note. One item in the
	 * answer fills or replaces every field not typed (typed ones get pills), and its custom field
	 * values go on the card; several replace the card in the list by as many, each with the same
	 * photos (and an empty note). 'failed' and 'cancelled' leave everything as it was.
	 */
	tellAi(): Promise<TellResult> {
		return this.ai.tell({
			before: () => this.syncPhotos(),
			applied: (item) => {
				const custom = filledCustomFields(item);
				const changed = Object.keys(custom).filter((name) => custom[name] !== this.custom[name]);
				if (changed.length > 0) {
					this.custom = { ...this.custom, ...custom };
					this.deps.commit({ customFields: this.custom });
				}
				return changed;
			},
			several: async (items) => {
				const split = this.deps.split;
				if (!split) return;
				const cards = await splitCards(this.storedCard(), items);
				if (this.closed) return;
				this._gone = true;
				split(cards);
			},
		});
	}

	/** The card as it is now, for a split to copy photos and identity from. */
	private storedCard(): ShelfCardRecord {
		return {
			...this.deps.card,
			form: this.form.snapshot(),
			photoIds: [...this.committed],
			...(this._crop ? { crop: { ...this._crop } } : {}),
		};
	}

	private remember(file: File, id: string): void {
		this.ids.set(file, id);
		this.files.set(id, file);
	}

	private idOf(file: File): Promise<string> {
		const known = this.ids.get(file);
		if (known) return Promise.resolve(known);
		let pending = this.adding.get(file);
		if (!pending) {
			pending = this.deps.photos.add(file).then(
				(id) => {
					this.remember(file, id);
					this.adding.delete(file);
					return id;
				},
				(error) => {
					// No id was made: a later change tries the file again.
					this.adding.delete(file);
					throw error;
				}
			);
			this.adding.set(file, pending);
		}
		return pending;
	}
}

/** The card's form over the app's shelf session; null when the card is gone. */
export function cardFormFor(
	cardId: string,
	session: ShelfSession = shelfSession
): CardFormSession | null {
	const record = session.record;
	const card = record?.cards.find((c) => c.id === cardId);
	if (!record || !card) return null;
	const plain = $state.snapshot(card) as ShelfCardRecord;
	const tileOf = record.tiles.find((t) => t.id === card.tileId);
	const kind = tileOf?.kind ?? 'one';
	return new CardFormSession({
		card: plain,
		kind,
		shelf: () => {
			const id = session.location;
			const path = id ? locationStore.pathOf(id) : undefined;
			return id && path ? { id, path } : null;
		},
		shelfPhotoId: kind === 'several' ? (tileOf?.photoIds[0] ?? null) : null,
		heldInSession: (assetId) => {
			const r = session.record;
			if (!r) return null;
			const others = { ...r, cards: r.cards.filter((c) => c.id !== cardId) };
			const holder = numberHolder(others, assetId);
			// Once it is an item, Homebox says who has it.
			return holder && !isAdded(r, holder) ? placeOf(r, holder) : null;
		},
		photos: {
			load: (id) => session.photoBlob(id),
			add: (blob) => session.addPhoto(blob),
			remove: (ids) => session.removePhotos(ids),
			// A tile's photos are the tile's; a crop or close-up the card made is dropped unless
			// another card (a split's twin) holds it too.
			owns: (id) => {
				const r = session.record;
				if (!r) return false;
				const others = [...r.cards, ...r.leftOut.map((e) => e.card)].filter((c) => c.id !== cardId);
				return (
					!r.tiles.some((t) => t.photoIds.includes(id)) &&
					!others.some((c) => c.photoIds.includes(id))
				);
			},
		},
		commit: (patch) =>
			session.update((r) => {
				const target = r.cards.find((c) => c.id === cardId);
				if (!target) return;
				if (patch.form) target.form = patch.form;
				if (patch.photoIds) target.photoIds = patch.photoIds;
				if (patch.customFields) target.customFields = patch.customFields;
				if (patch.crop === null) delete target.crop;
				else if (patch.crop) target.crop = patch.crop;
			}),
		split: (cards) => session.update((r) => void replaceCard(r, cardId, cards)),
	});
}
