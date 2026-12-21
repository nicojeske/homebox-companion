/**
 * Submit all (spec #46, #171): runs in the frontend, one card at a time in list order, while the
 * person watches ("Adding 4 of 12..."). Each included card goes through a `CardWriter` (the one
 * write that makes or updates its item), then its photos go up, primary first. What happened is
 * written back onto the card in the session (`card.submit`), so a reload keeps it: a card whose
 * item exists never creates again, a failed card shows its reason and the next one still runs,
 * a card whose photos failed keeps the item and its list of photos left.
 *
 * - `run()` does every included card that has no item yet (also what Retry failed does).
 * - `retryPhotos(cardId)` uploads the photos a card still owes.
 * - `finish()` turns the cards into the Done summary (`done`); the caller opens Done and clears
 *   the session (`openDone` in `lib/shelf/navigate.ts`).
 *
 * The seam for "already have it" cards (#177): `writerFor(card)` picks the writer. The default
 * writes Quick-add's create call (Move tag here when set); an update writer returns the same
 * `WrittenItem` and sets `claimPrimary: false` (the existing item keeps its own primary photo).
 * Every written item refreshes counts and Search once at the end (`refreshAfterItemWrite`); the
 * shelf location is remembered as the last location used for an add.
 */
import { items, type QuickAddRequest, type QuickAddResult } from '$lib/api/items';
import { refreshAfterItemWrite } from '$lib/services/itemStateChange';
import type { ShelfCardRecord, ShelfCardSubmit } from '$lib/services/shelfSessionStore';
import { submitState } from '$lib/shelf/submit';
import { errorMessage } from '$lib/utils/errorMessage';
import { locationStore } from '$lib/stores/locations.svelte';
import { saveLastLocation } from '$lib/utils/quickAddLocation';
import { QuickAddForm } from './quickAddForm.svelte';
import { shelfSession, type ShelfSession } from './shelfSession.svelte';

export interface WrittenItem {
	id: string;
	name: string;
	assetId: string | null;
	/** An existing item that was updated (#177), not a new one. */
	updated?: boolean;
}

export interface WriterContext {
	/** The shelf the cards go to. */
	shelf: { id: string };
	signal?: AbortSignal;
}

export interface CardWriter {
	/** The one write for the card's item; throws the reason when it fails (nothing is kept). */
	write(card: ShelfCardRecord, ctx: WriterContext): Promise<WrittenItem>;
	/** Whether the card's first photo asks to be the item's primary (false for an existing item). */
	claimPrimary: boolean;
}

/** The request of a card: Quick-add's own rules over the stored form, plus the AI's custom fields. */
export function cardRequest(card: ShelfCardRecord, shelf: { id: string }): QuickAddRequest {
	const form = new QuickAddForm();
	form.restore(card.form);
	if (!form.location) form.setLocation({ id: shelf.id, path: '' }, null);
	const body = form.request();
	if (card.customFields && Object.keys(card.customFields).length > 0) {
		body.customFields = { ...card.customFields };
	}
	return body;
}

export interface SubmitDeps {
	session: Pick<ShelfSession, 'record' | 'update' | 'photoBlob'>;
	quickAdd: (body: QuickAddRequest, signal?: AbortSignal) => Promise<QuickAddResult>;
	upload: (
		itemId: string,
		file: File,
		options: { primary: boolean; signal?: AbortSignal }
	) => Promise<unknown>;
	/** After a run that wrote something: counts and Search. */
	refresh: () => void;
	rememberLocation: (id: string) => void;
	/** Which writer a card goes through; the default creates. */
	writerFor?: (card: ShelfCardRecord) => CardWriter;
	pathOf: (locationId: string) => string | null;
}

export interface DoneSummary {
	location: { id: string; path: string };
	added: { id: string; name: string }[];
	updated: { id: string; name: string }[];
	/** Added items that carry a tag number. */
	tagged: number;
}

function createWriter(deps: SubmitDeps): CardWriter {
	return {
		claimPrimary: true,
		async write(card, ctx) {
			const result = await deps.quickAdd(cardRequest(card, ctx.shelf), ctx.signal);
			return {
				id: result.item.id,
				name: result.item.name,
				assetId: result.item.assetId ?? null,
			};
		},
	};
}

export class ShelfSubmit {
	running = $state(false);
	/** The card being written now, and its place in this run. */
	currentId = $state<string | null>(null);
	progress = $state<{ current: number; total: number } | null>(null);
	/** Set by `finish()`; Done reads it. */
	done = $state<DoneSummary | null>(null);
	/** Cards whose photos are being retried. */
	retrying = $state<string[]>([]);

	readonly #deps: SubmitDeps;

	constructor(deps?: Partial<SubmitDeps>) {
		this.#deps = {
			session: shelfSession,
			quickAdd: items.quickAdd,
			upload: (id, file, options) => items.uploadAttachment(id, file, options),
			refresh: refreshAfterItemWrite,
			rememberLocation: (id) => saveLastLocation(id),
			pathOf: () => null,
			...deps,
		};
	}

	#writer(card: ShelfCardRecord): CardWriter {
		return this.#deps.writerFor?.(card) ?? createWriter(this.#deps);
	}

	#card(id: string): ShelfCardRecord | undefined {
		return this.#deps.session.record?.cards.find((c) => c.id === id);
	}

	#set(id: string, submit: ShelfCardSubmit | undefined): void {
		this.#deps.session.update((r) => {
			const card = r.cards.find((c) => c.id === id);
			if (card) card.submit = submit;
		});
	}

	/**
	 * Every included card without an item, in list order. A failed card stays in the list with its
	 * reason and the run goes on. Resolves `'done'` when every included card has its item and no
	 * photos are owed (the caller opens Done), else `'stopped'`.
	 */
	async run(signal?: AbortSignal): Promise<'done' | 'stopped'> {
		const record = this.#deps.session.record;
		if (this.running || !record?.location) return 'stopped';
		const shelf = { id: record.location };
		const targets = submitState(record).waiting.map((c) => c.id);
		this.running = true;
		let wrote = false;
		try {
			for (const [i, id] of targets.entries()) {
				const card = this.#card(id);
				if (!card) continue;
				this.currentId = id;
				this.progress = { current: i + 1, total: targets.length };
				const writer = this.#writer(card);
				let item: WrittenItem;
				try {
					item = await writer.write(card, { shelf, signal });
				} catch (error) {
					this.#set(id, { error: errorMessage(error, 'Could not add the item') });
					continue;
				}
				wrote = true;
				const photoIds = [...card.photoIds];
				// The item exists from here on: a reload or a retry never creates it again.
				this.#set(id, {
					item: { ...item },
					photosLeft: photoIds,
					photoTotal: photoIds.length,
				});
				await this.#uploadPhotos(id, writer.claimPrimary, signal);
			}
		} finally {
			this.running = false;
			this.currentId = null;
			this.progress = null;
			if (wrote) this.#remember(shelf.id);
		}
		return this.#finished() ? 'done' : 'stopped';
	}

	#remember(shelfId: string): void {
		this.#deps.rememberLocation(shelfId);
		this.#deps.refresh();
	}

	#finished(): boolean {
		const record = this.#deps.session.record;
		if (!record) return false;
		const state = submitState(record);
		return state.allAdded && state.photoIssues.length === 0;
	}

	/** Uploads the photos a card still owes (primary first); what fails stays in `photosLeft`. */
	async #uploadPhotos(id: string, claimPrimary: boolean, signal?: AbortSignal): Promise<void> {
		const card = this.#card(id);
		const submit = card?.submit;
		if (!card || !submit?.item) return;
		const itemId = submit.item.id;
		const first = card.photoIds[0];
		let left = submit.photosLeft ?? [];
		for (const photoId of card.photoIds) {
			if (!left.includes(photoId)) continue;
			try {
				const blob = await this.#deps.session.photoBlob(photoId);
				if (!blob) throw new Error('The photo is missing');
				const file = new File([blob], `photo-${photoId}.jpg`, {
					type: blob.type || 'image/jpeg',
				});
				await this.#deps.upload(itemId, file, {
					primary: claimPrimary && photoId === first,
					signal,
				});
				left = left.filter((p) => p !== photoId);
			} catch {
				// Stays in `left`: the card says so and offers Retry.
			}
		}
		const rest = card.photoIds.filter((p) => left.includes(p));
		this.#deps.session.update((r) => {
			const c = r.cards.find((x) => x.id === id);
			if (c?.submit) c.submit.photosLeft = rest;
		});
	}

	/** A card's Retry: the photos it still owes. Resolves like `run`. */
	async retryPhotos(cardId: string, signal?: AbortSignal): Promise<'done' | 'stopped'> {
		const card = this.#card(cardId);
		if (this.running || this.retrying.includes(cardId) || !card?.submit?.item) return 'stopped';
		this.retrying = [...this.retrying, cardId];
		try {
			await this.#uploadPhotos(cardId, this.#writer(card).claimPrimary, signal);
			const record = this.#deps.session.record;
			if (record?.location && (this.#card(cardId)?.submit?.photosLeft?.length ?? 0) === 0) {
				this.#remember(record.location);
			}
		} finally {
			this.retrying = this.retrying.filter((id) => id !== cardId);
		}
		return this.#finished() ? 'done' : 'stopped';
	}

	/** The Done summary from the cards that have their items (`done` is set; the session is the caller's to clear). */
	finish(): DoneSummary | null {
		const record = this.#deps.session.record;
		if (!record?.location) return null;
		const withItem = submitState(record).included.filter((c) => c.submit?.item);
		const summary: DoneSummary = {
			location: {
				id: record.location,
				path: this.#deps.pathOf(record.location) ?? '',
			},
			added: withItem.flatMap((c) =>
				c.submit?.item && !c.submit.item.updated
					? [{ id: c.submit.item.id, name: c.submit.item.name }]
					: []
			),
			updated: withItem.flatMap((c) =>
				c.submit?.item?.updated ? [{ id: c.submit.item.id, name: c.submit.item.name }] : []
			),
			tagged: withItem.filter(
				(c) => !c.submit?.item?.updated && c.form.fields.assetTag.value.trim() !== ''
			).length,
		};
		this.done = summary;
		return summary;
	}

	clearDone(): void {
		this.done = null;
	}
}

export const shelfSubmit = new ShelfSubmit({ pathOf: (id) => locationStore.pathOf(id) ?? null });
