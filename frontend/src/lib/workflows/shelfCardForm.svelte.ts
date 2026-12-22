/**
 * The shelf scan's card form (spec #46, #173): Quick-add's form for one card on Review. A
 * per-card session with what the fields need (`FieldsSession`) and none of Quick-add's draft,
 * save, presets or duplicate sheet. Edits go to the card as they are made (`commit`, the
 * session's debounced save); photos are the session's Blobs, mapped to `File`s while the form is
 * open. Photo AI is Quick-add's (`QuickAddAi`) over the card's photos; a several-things card
 * sends its current name and description along as context.
 *
 * Crop (a several-things card: the crop replaces the shelf photo as the card's primary, Use
 * whole photo puts it back) and Tell the AI what's wrong (`tellAi`: `/correct` with the card's
 * photos and fields; one answer fills or replaces the fields not typed, several split the card)
 * work on `photos` and `form` (#174).
 *
 * `scan` is what Review hands the codes to while the form is open; `printTag` reserves a number
 * that shows on the card and is written at Submit all.
 */
import { entities } from '$lib/api/entities';
import { vision } from '$lib/api/vision';
import type { FieldsSession } from '$lib/components/quick-add/fieldsSession';
import { splitCards, replaceCard } from '$lib/shelf/cardSplit';
import type { ShelfCardCrop, ShelfCardRecord, ShelfPlace } from '$lib/services/shelfSessionStore';
import type { DetectedItem, MergeItem, ThumbnailTransform } from '$lib/types';
import { UNDO_TOAST_MS } from '$lib/services/undoableToast';
import { locationStore } from '$lib/stores/locations.svelte';
import { showToast } from '$lib/stores/ui.svelte';
import { createLogger } from '$lib/utils/logger';
import { untrack } from 'svelte';
import { SvelteMap } from 'svelte/reactivity';
import { printerSettings } from './printerSettings.svelte';
import { QuickAddAi, answerFields, filledCustomFields, offerAiTags } from './quickAddAi.svelte';
import { QuickAddAssetTag } from './quickAddAssetTag.svelte';
import { QuickAddBarcode } from './quickAddBarcode.svelte';
import { QuickAddForm, type FieldName, type FormSnapshot } from './quickAddForm.svelte';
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
	/** The tile's shelf photo of a several-things card: what Crop works on; null on a one-thing card. */
	shelfPhotoId?: string | null;
	/** Write part of the card back to the session (`crop: null` clears the crop). */
	commit(patch: {
		form?: FormSnapshot;
		photoIds?: string[];
		crop?: ShelfCardCrop | null;
		customFields?: Record<string, string>;
	}): void;
	/** Replace the card in the list by these cards (Tell the AI answered with several items). */
	split?(cards: ShelfCardRecord[]): void;
}

function notify(message: string, undo?: () => void): void {
	showToast(
		message,
		'success',
		UNDO_TOAST_MS,
		undo ? { action: { label: 'Undo', run: undo } } : undefined
	);
}

export class CardFormSession implements FieldsSession {
	readonly form = new QuickAddForm();
	readonly photos = new QuickAddPhotos();
	readonly barcode = new QuickAddBarcode(
		this.form,
		// The card's duplicate line re-reads on a barcode change (shelfDuplicates), not from here.
		() => {},
		(message, undo) => notify(message, undo)
	);
	readonly ai = new QuickAddAi(this.form, this.photos, {
		onAnswer: (item) => void offerAiTags(this.form, item),
		context: () => this.aiContext(),
	});
	readonly assetTag = new QuickAddAssetTag(this.form, {
		holdersOf: (id) => entities.holdersOf(id),
		nextTag: async () => {
			await printerSettings.ensureLoaded();
			return printerSettings.state?.next_tag_number ?? null;
		},
		notify: (message, undo) => notify(message, undo),
	});
	/** What a scanned code does to the open form (#175 registers it as the scan task). */
	readonly scan = new QuickAddScan(this.form, this.barcode, {
		assetTag: this.assetTag,
		lookups: { get: (id) => entities.get(id), holdersOf: (id) => entities.holdersOf(id) },
		pathOf: (id) => locationStore.pathOf(id),
		notify: (message, undo) => notify(message, undo),
	});
	/** Print tag (#179), Quick-add's: reserves a pair, the number shows on the card, written at Submit all. */
	readonly printTag = new QuickAddPrintTag(this.form, {
		reserve: (count) => printerSettings.reserve(count),
		print: (pairs, options) => tagPrint.print(pairs, options),
		reprintLastAction: () => tagPrint.reprintLastAction(),
		notify: (message, action) => showToast(message, 'success', UNDO_TOAST_MS, { action }),
	});

	/** The word the fields use for what writes the card: "moves from Drill on Submit all". */
	readonly writeWord = 'Submit all';

	private _ready = $state(false);
	/** The session id of each File on the form. */
	private readonly ids = new WeakMap<File, string>();
	private readonly adding = new SvelteMap<File, Promise<string>>();
	/** The photo ids the card holds in the session now. */
	private committed: string[];
	private syncRun = 0;
	private syncing: Promise<void> = Promise.resolve();
	private _crop = $state<ShelfCardCrop | null>(null);
	/** The photo on the form that is the crop. */
	private cropFile: File | null = null;
	private _telling = $state(false);
	private tellController: AbortController | null = null;
	private _gone = false;

	constructor(private readonly deps: CardFormDeps) {
		this.committed = [...deps.card.photoIds];
		this._crop = deps.card.crop ? { ...deps.card.crop } : null;
	}

	/** The card's form and photos are loaded: the sheet can show. */
	get ready(): boolean {
		return this._ready;
	}

	/** Why the form cannot be left yet; '' when it can. Location always has a value (`watch`). */
	get blocker(): string {
		return this.form.field('name').value.trim() === '' ? 'Name needed' : '';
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
			this.ids.set(file, id);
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
		return () => {
			this.tellController?.abort();
			stop();
			stopAi();
		};
	}

	/**
	 * Done: wait for the tag picker and the photos in flight, store the form. False while the
	 * name is missing (the sheet stays open).
	 */
	async finish(): Promise<boolean> {
		// A card Tell the AI split is gone from the list: nothing to store, nothing to hold back.
		if (this._gone) return true;
		if (this.blocker) return false;
		await this.form.whenTagsSettled(TAGS_WAIT_MS);
		this.keepLocation();
		this.deps.commit({ form: this.form.snapshot() });
		await this.syncPhotos();
		return true;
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
		const crop = this.settleCrop(files);
		const same =
			ids.length === this.committed.length && ids.every((id, i) => id === this.committed[i]);
		if (same && !crop) return;
		const dropped = this.committed.filter((id) => !ids.includes(id) && this.deps.photos.owns(id));
		this.committed = ids;
		this.deps.commit({ photoIds: ids, ...(crop ? { crop: crop.value } : {}) });
		if (dropped.length > 0) await this.deps.photos.remove(dropped).catch(() => {});
	}

	/**
	 * Keep the crop record in step with the photos: it learns the cropped photo's id once the
	 * session stored it, follows it through Crop & rotate (the edited copy is still the crop, so
	 * Use whole photo still restores the shelf photo) and goes when that photo was removed.
	 * Returns the change to commit.
	 */
	private settleCrop(files: File[]): { value: ShelfCardCrop | null } | null {
		const crop = this._crop;
		if (!crop) return null;
		const from = this.cropFile;
		if (from && !files.includes(from))
			this.cropFile = files.find((f) => this.photos.isReplacementOf(f, from)) ?? null;
		if (!this.cropFile || !files.includes(this.cropFile)) {
			this._crop = null;
			this.cropFile = null;
			return { value: null };
		}
		const photoId = this.ids.get(this.cropFile) ?? null;
		if (photoId === crop.photoId) return null;
		this._crop = { ...crop, photoId };
		return { value: this._crop };
	}

	/** The card is a several-things card and so has a shelf photo to crop. */
	get canCrop(): boolean {
		return this.deps.kind === 'several' && !!this.deps.shelfPhotoId;
	}

	/** The photo on the form is a crop: Use whole photo shows. */
	get cropped(): boolean {
		return this._crop !== null && this.cropFile !== null;
	}

	/** Where the editor reopens: the last crop's handles. */
	get cropTransform(): ThumbnailTransform | undefined {
		return this._crop ? { ...this._crop.transform, dataUrl: null } : undefined;
	}

	/** The whole shelf photo, what the crop editor works on. */
	async shelfPhoto(): Promise<File | null> {
		const id = this.deps.shelfPhotoId;
		const blob = id ? await this.deps.photos.load(id) : null;
		if (!id || !blob) return null;
		const file = new File([blob], `${id}.jpg`, { type: blob.type || 'image/jpeg' });
		this.ids.set(file, id);
		return file;
	}

	/** The photo standing for the shelf photo on the form: the crop, or the shelf photo itself. */
	private shelfSlot() {
		const crop = this.cropFile;
		const id = this.deps.shelfPhotoId;
		return this.photos.items.find((p) => (crop ? p.file === crop : this.ids.get(p.file) === id));
	}

	/** Crop saved: the cropped photo replaces the shelf photo and is the card's primary. */
	applyCrop(file: File, transform: ThumbnailTransform): void {
		const originalId = this.deps.shelfPhotoId;
		if (!originalId) return;
		const slot = this.shelfSlot();
		if (slot) this.photos.replace(slot.id, file);
		else this.photos.add([file]);
		const added = this.photos.items.find((p) => p.file === file);
		if (added) this.photos.makePrimary(added.id);
		this.cropFile = file;
		const { scale, rotation, offsetX, offsetY, sourceImageIndex } = transform;
		this._crop = {
			originalId,
			photoId: null,
			transform: { scale, rotation, offsetX, offsetY, sourceImageIndex },
		};
		void this.syncPhotos();
	}

	/** Use whole photo: the shelf photo stands where the crop was. */
	async useWholePhoto(): Promise<void> {
		const original = await this.shelfPhoto();
		const slot = this.shelfSlot();
		if (!original || !slot || !this._crop) return;
		this.photos.replace(slot.id, original);
		this.cropFile = null;
		this._crop = null;
		this.deps.commit({ crop: null });
		void this.syncPhotos();
	}

	/** Tell the AI is running. */
	get telling(): boolean {
		return this._telling;
	}

	/** The form's fields as /correct takes them. */
	private currentItem(): MergeItem {
		const text = (name: FieldName) => this.form.field(name).value.trim() || null;
		const quantity = Math.trunc(Number(this.form.field('quantity').value));
		const price = Number(text('price')?.replace(',', '.'));
		return {
			name: this.form.field('name').value.trim(),
			quantity: Number.isFinite(quantity) && quantity >= 1 ? quantity : 1,
			description: text('description'),
			manufacturer: text('manufacturer'),
			model_number: text('model'),
			serial_number: text('serial'),
			purchase_price: Number.isFinite(price) && price > 0 ? price : null,
			purchase_from: text('purchasedFrom'),
			notes: text('notes'),
		};
	}

	/**
	 * Tell the AI what's wrong: `/correct` with the card's photos and fields. One item in the
	 * answer fills or replaces every field not typed (typed ones get pills); several replace the
	 * card in the list by as many, each with the same photos. 'failed' leaves everything as it was.
	 */
	async tellAi(note: string): Promise<'applied' | 'split' | 'nothing' | 'failed'> {
		const files = this.photos.items.map((p) => p.file);
		if (this._telling || files.length === 0 || !note.trim()) return 'failed';
		const controller = new AbortController();
		this.tellController = controller;
		this._telling = true;
		try {
			await this.syncPhotos();
			const response = await vision.correct(files, this.currentItem(), note.trim(), {
				signal: controller.signal,
			});
			if (controller.signal.aborted) return 'failed';
			const [first, ...more] = response.items;
			if (!first) return 'nothing';
			if (more.length === 0) {
				await this.applyAnswer(first);
				return 'applied';
			}
			const split = this.deps.split;
			if (!split) return 'failed';
			const cards = await splitCards(this.storedCard(), response.items);
			this._gone = true;
			split(cards);
			return 'split';
		} catch {
			if (!controller.signal.aborted) showToast("Couldn't reach the AI", 'error');
			return 'failed';
		} finally {
			this._telling = false;
			if (this.tellController === controller) this.tellController = null;
		}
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

	private async applyAnswer(item: DetectedItem & { suggested_tags?: string[] | null }) {
		for (const [name, value] of answerFields(item)) this.form.correct(name, value);
		await offerAiTags(this.form, item);
		const custom = filledCustomFields(item);
		if (Object.keys(custom).length > 0) {
			this.deps.commit({ customFields: { ...this.deps.card.customFields, ...custom } });
		}
	}

	private idOf(file: File): Promise<string> {
		const known = this.ids.get(file);
		if (known) return Promise.resolve(known);
		let pending = this.adding.get(file);
		if (!pending) {
			pending = this.deps.photos.add(file).then(
				(id) => {
					this.ids.set(file, id);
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
