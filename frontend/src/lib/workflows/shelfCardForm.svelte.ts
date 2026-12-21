/**
 * The shelf scan's card form (spec #46, #173): Quick-add's form for one card on Review. A
 * per-card session with what the fields need (`FieldsSession`) and none of Quick-add's draft,
 * save, presets or duplicate sheet. Edits go to the card as they are made (`commit`, the
 * session's debounced save); photos are the session's Blobs, mapped to `File`s while the form is
 * open. Photo AI is Quick-add's (`QuickAddAi`) over the card's photos; a several-things card
 * sends its current name and description along as context.
 *
 * Seams for later tickets: `scan` (#175 registers it as the task while the form is open),
 * `barcode`'s match callback (#177 makes the card a likely duplicate), crop
 * and Tell the AI (#174) work on `photos` and `form`.
 */
import { entities } from '$lib/api/entities';
import type { DuplicateCandidate } from '$lib/api/items';
import type { FieldsSession } from '$lib/components/quick-add/fieldsSession';
import type { ShelfCardRecord } from '$lib/services/shelfSessionStore';
import { UNDO_TOAST_MS } from '$lib/services/undoableToast';
import { locationStore } from '$lib/stores/locations.svelte';
import { showToast } from '$lib/stores/ui.svelte';
import { untrack } from 'svelte';
import { SvelteMap } from 'svelte/reactivity';
import { printerSettings } from './printerSettings.svelte';
import { QuickAddAi, offerAiTags } from './quickAddAi.svelte';
import { QuickAddAssetTag } from './quickAddAssetTag.svelte';
import { QuickAddBarcode } from './quickAddBarcode.svelte';
import { QuickAddForm, type FormSnapshot } from './quickAddForm.svelte';
import { QuickAddPhotos } from './quickAddPhotos.svelte';
import { QuickAddPrintTag } from './quickAddPrintTag.svelte';
import { QuickAddScan } from './quickAddScan.svelte';
import { shelfSession, type ShelfSession } from './shelfSession.svelte';
import { tagPrint } from './tagPrint.svelte';

/** How long Done waits for the open tag picker to hand over its Tags. */
const TAGS_WAIT_MS = 3000;

export interface CardFormDeps {
	/** The card as stored, as plain data. */
	card: ShelfCardRecord;
	/** What the card is about: a several-things card's AI runs get its name as context. */
	kind: 'one' | 'several';
	/** The shelf location: where a card whose Location was cleared goes back to. */
	shelf(): { id: string; path: string } | null;
	photos: {
		load(id: string): Promise<Blob | null>;
		add(blob: Blob): Promise<string>;
		/** Drop photos the card owned (close-ups it was given), never the tile's. */
		remove(ids: string[]): Promise<void>;
		/** The card added this one (it is no tile's photo). */
		owns(id: string): boolean;
	};
	/** Write part of the card back to the session. */
	commit(patch: { form?: FormSnapshot; photoIds?: string[] }): void;
	/** Existing items the barcode matched: #177 turns these into the card's duplicate line. */
	onBarcodeMatches?(candidates: DuplicateCandidate[]): void;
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
		(found) => this.deps.onBarcodeMatches?.(found),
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

	private _ready = $state(false);
	/** The session id of each File on the form. */
	private readonly ids = new WeakMap<File, string>();
	private readonly adding = new SvelteMap<File, Promise<string>>();
	/** The photo ids the card holds in the session now. */
	private committed: string[];
	private syncRun = 0;
	private syncing: Promise<void> = Promise.resolve();

	constructor(private readonly deps: CardFormDeps) {
		this.committed = [...deps.card.photoIds];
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
			stop();
			stopAi();
		};
	}

	/**
	 * Done: wait for the tag picker and the photos in flight, store the form. False while the
	 * name is missing (the sheet stays open).
	 */
	async finish(): Promise<boolean> {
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
		this.syncing = this.syncing.then(() => this.runSync(run));
		return this.syncing;
	}

	private async runSync(run: number): Promise<void> {
		const files = this.photos.items.map((p) => p.file);
		await Promise.all(files.map((file) => this.idOf(file)));
		// A newer change follows: it stores the state that counts.
		if (run !== this.syncRun) return;
		const ids = files.flatMap((file) => this.ids.get(file) ?? []);
		const same =
			ids.length === this.committed.length && ids.every((id, i) => id === this.committed[i]);
		if (same) return;
		const dropped = this.committed.filter((id) => !ids.includes(id) && this.deps.photos.owns(id));
		this.committed = ids;
		this.deps.commit({ photoIds: ids });
		if (dropped.length > 0) await this.deps.photos.remove(dropped).catch(() => {});
	}

	private idOf(file: File): Promise<string> {
		const known = this.ids.get(file);
		if (known) return Promise.resolve(known);
		let pending = this.adding.get(file);
		if (!pending) {
			pending = this.deps.photos.add(file).then((id) => {
				this.ids.set(file, id);
				this.adding.delete(file);
				return id;
			});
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
	const kind = record.tiles.find((t) => t.id === card.tileId)?.kind ?? 'one';
	return new CardFormSession({
		card: plain,
		kind,
		shelf: () => {
			const id = session.location;
			const path = id ? locationStore.pathOf(id) : undefined;
			return id && path ? { id, path } : null;
		},
		photos: {
			load: (id) => session.photoBlob(id),
			add: (blob) => session.addPhoto(blob),
			remove: (ids) => session.removePhotos(ids),
			owns: (id) => !session.record?.tiles.some((t) => t.photoIds.includes(id)),
		},
		commit: (patch) =>
			session.update((r) => {
				const target = r.cards.find((c) => c.id === cardId);
				if (!target) return;
				if (patch.form) target.form = patch.form;
				if (patch.photoIds) target.photoIds = patch.photoIds;
			}),
	});
}
