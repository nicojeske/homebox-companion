/**
 * Submit all (spec #46, #171): runs in the frontend, one card at a time in list order, while the
 * person watches ("Adding 4 of 12..."). Each included card goes through a `CardWriter` (the one
 * write that makes or updates its item), then its photos go up, primary first. What happened is
 * written back onto the card in the session (`card.submit`), so a reload keeps it: a card whose
 * item exists never creates again, a failed card shows its reason and the next one still runs,
 * a card whose photos failed keeps the item and its list of photos left.
 *
 * - `run()` does every included card that has no item yet (also what Retry failed does). Cards
 *   with a tag number go first (#213 G8): without the Asset ID ceiling Homebox's automatic number
 *   for an untagged item could be a tag already scanned for a later card.
 * - A card whose form is open (`keepOpen`) is written after the others, once its form is left: what
 *   is typed there goes into its item.
 * - `busy(cardId)`: the card is being written, so nothing may change it or take it off the list.
 * - `retryPhotos(cardId)` uploads the photos a card still owes.
 * - `finish()` turns the cards into the Done summary (`done`); the caller opens Done and clears
 *   the session (`openDone` in `lib/shelf/navigate.ts`).
 *
 * "Already have it" cards (#177) have left the list (`record.leftOut`, reason `have`): after the
 * included cards the run also goes through those entries, each through the update writer (This
 * is it's ticked lines through the item state service, then the photos with `claimPrimary:
 * false`: the existing item keeps its own primary photo). Their result is kept on the entry's
 * card like any other. `writerFor(card)` can swap either writer.
 * Every written item refreshes counts and Search once at the end (`refreshAfterItemWrite`); the
 * shelf location is remembered as the last location used for an add.
 */
import { ApiError } from '$lib/api/client';
import { items, type QuickAddRequest, type QuickAddResult } from '$lib/api/items';
import { refreshAfterItemWrite } from '$lib/services/itemStateChange';
import type {
	ShelfCardRecord,
	ShelfPlace,
	ShelfCardSubmit,
	ShelfSessionRecord,
} from '$lib/services/shelfSessionStore';
import { hasName, submitState } from '$lib/shelf/submit';
import { haveEntries, type HaveEntry } from '$lib/shelf/thisIsIt';
import { errorMessage } from '$lib/utils/errorMessage';
import { locationStore } from '$lib/stores/locations.svelte';
import { saveLastLocation } from '$lib/utils/quickAddLocation';
import { recordRecentTags } from '$lib/utils/recentTags';
import { QuickAddForm } from './quickAddForm.svelte';
import { writeLines, type ThisIsItLine } from './quickAddThisIsIt.svelte';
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
	/** False when the card sends no photos (an update with Add my photos unticked). */
	photos?: boolean;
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
	/** The ticked Update this item lines on an existing item (the item state service). */
	updateItem?: (
		itemId: string,
		lines: readonly ThisIsItLine[],
		signal?: AbortSignal
	) => Promise<unknown>;
}

export interface DoneSummary {
	/** Where the run's items are: the shelf, or where Move all to… took them all. */
	location: ShelfPlace;
	/** The shelf and everywhere Move all to… was pointed at; set by the first move. */
	places?: ShelfPlace[];
	/**
	 * `tagged`: this session gave it a tag (Done never goes by the number alone). `seen`: the
	 * number Done read first, so a later different one counts as given.
	 */
	added: { id: string; name: string; tagged: boolean; seen?: string | null }[];
	/** `onShelf`: Done saw it on the shelf, so Move all to… takes it. */
	updated: { id: string; name: string; onShelf?: boolean }[];
	/** Added items that carry a tag number. */
	tagged: number;
}

function createWriter(deps: SubmitDeps): CardWriter {
	return {
		claimPrimary: true,
		async write(card, ctx) {
			const result = await deps.quickAdd(cardRequest(card, ctx.shelf), ctx.signal);
			recordRecentTags(card.form.tags ?? []);
			return {
				id: result.item.id,
				name: result.item.name,
				assetId: result.item.assetId ?? null,
			};
		},
	};
}

/** The update path of an "already have it" entry: nothing is written that the item has. */
function updateWriter(deps: SubmitDeps, entry: HaveEntry): CardWriter {
	const plan = entry.reason.plan ?? [];
	return {
		claimPrimary: false,
		photos: plan.find((l) => l.key === 'photos')?.checked ?? false,
		async write(_card, ctx) {
			try {
				await (deps.updateItem ?? writeLines)(entry.reason.itemId, plan, ctx.signal);
			} catch (error) {
				// 409: the item has all of it already (another card gave it first): nothing to write.
				if (!(error instanceof ApiError && error.status === 409)) throw error;
			}
			return {
				id: entry.reason.itemId,
				name: entry.reason.itemName,
				assetId: null,
				updated: true,
			};
		},
	};
}

/** The card carries a tag number of its own: its write gives the item that tag. */
function hasTag(card: ShelfCardRecord | undefined): boolean {
	return !!card && card.form.fields.assetTag.value.trim() !== '';
}

function findCard(record: ShelfSessionRecord, id: string): ShelfCardRecord | undefined {
	return (
		record.cards.find((c) => c.id === id) ?? haveEntries(record).find((e) => e.id === id)?.card
	);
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
	/** The card whose form is open. */
	#open: { id: string; left: Promise<void> } | null = null;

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

	/** This card is being written now (or its photos are going up). */
	busy(cardId: string): boolean {
		return this.currentId === cardId;
	}

	/** The card's form opened: a run waits with it until the returned function is called. */
	keepOpen(cardId: string): () => void {
		let release = () => {};
		const open = { id: cardId, left: new Promise<void>((done) => (release = done)) };
		this.#open = open;
		return () => {
			if (this.#open === open) this.#open = null;
			release();
		};
	}

	/**
	 * The next card of the run: the one whose form is open last, once it is left. An untagged card
	 * does not overtake an open tagged one.
	 */
	async #next(queue: string[]): Promise<string> {
		for (;;) {
			const open = this.#open?.id;
			const at = queue.findIndex((id) => id !== open);
			const overtakes = at > 0 && hasTag(this.#card(queue[0])) && !hasTag(this.#card(queue[at]));
			if (at >= 0 && !overtakes) return queue.splice(at, 1)[0];
			await this.#open?.left;
		}
	}

	/** The card is an "already have it" entry: the run updates its item. */
	#updates(id: string): HaveEntry | undefined {
		const record = this.#deps.session.record;
		return record ? haveEntries(record).find((e) => e.id === id) : undefined;
	}

	#writer(card: ShelfCardRecord): CardWriter {
		const custom = this.#deps.writerFor?.(card);
		if (custom) return custom;
		const have = this.#updates(card.id);
		return have ? updateWriter(this.#deps, have) : createWriter(this.#deps);
	}

	/** An included card, or the card of a left-out "already have it" entry. */
	#card(id: string): ShelfCardRecord | undefined {
		const record = this.#deps.session.record;
		return record ? findCard(record, id) : undefined;
	}

	#set(id: string, submit: ShelfCardSubmit | undefined): void {
		this.#deps.session.update((r) => {
			const card = findCard(r, id);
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
		const state = submitState(record);
		const queue = [...state.waiting, ...state.haveWaiting.map((e) => e.card)]
			.sort((a, b) => Number(hasTag(b)) - Number(hasTag(a)))
			.map((c) => c.id);
		const total = queue.length;
		this.running = true;
		let wrote = false;
		try {
			while (queue.length > 0) {
				this.currentId = null;
				this.progress = { current: total - queue.length + 1, total };
				const id = await this.#next(queue);
				if (signal?.aborted) break;
				const card = this.#card(id);
				// Left out, or its name was taken off, since the run began.
				if (!card || (!this.#updates(id) && !hasName(card))) continue;
				this.currentId = id;
				const writer = this.#writer(card);
				let item: WrittenItem;
				try {
					item = await writer.write(card, { shelf, signal });
				} catch (error) {
					// Cancelled (leaving the page): stop here, this card and the rest stay as they were.
					if (signal?.aborted) break;
					this.#set(id, { error: errorMessage(error, 'Could not add the item') });
					continue;
				}
				wrote = true;
				const photoIds = writer.photos === false ? [] : [...card.photoIds];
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
		return state.finished;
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
				// Stays in `left`: the card says so and offers Retry. A cancelled run sends no more.
				if (signal?.aborted) break;
			}
		}
		const rest = card.photoIds.filter((p) => left.includes(p));
		this.#deps.session.update((r) => {
			const c = findCard(r, id);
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
		const withItem = [
			...submitState(record).included,
			...haveEntries(record).map((e) => e.card),
		].filter((c) => c.submit?.item);
		const summary: DoneSummary = {
			location: {
				id: record.location,
				path: this.#deps.pathOf(record.location) ?? '',
			},
			added: withItem.flatMap((c) =>
				c.submit?.item && !c.submit.item.updated
					? [{ id: c.submit.item.id, name: c.submit.item.name, tagged: hasTag(c) }]
					: []
			),
			updated: withItem.flatMap((c) =>
				c.submit?.item?.updated ? [{ id: c.submit.item.id, name: c.submit.item.name }] : []
			),
			tagged: withItem.filter((c) => !c.submit?.item?.updated && hasTag(c)).length,
		};
		this.done = summary;
		return summary;
	}

	clearDone(): void {
		this.done = null;
	}
}

export const shelfSubmit = new ShelfSubmit({ pathOf: (id) => locationStore.pathOf(id) ?? null });
