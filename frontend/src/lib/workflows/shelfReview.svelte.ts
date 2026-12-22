/**
 * What Review does to the session (spec #46): every change a card row, the Left out list or the
 * duplicate sheet asks for, with its toast and Undo, so the page only draws and forwards. The
 * session record is only ever changed through `shelfSession.update`. Also owns Review's scan
 * (`ReviewScan`) with its real lookups.
 */
import { barcode as barcodeApi } from '$lib/api/barcode';
import { entities } from '$lib/api/entities';
import type { DuplicateCandidate } from '$lib/api/items';
import { markCard } from '$lib/shelf/cardMark';
import { ReviewScan } from '$lib/shelf/reviewScan.svelte';
import { dismissExisting, existingOf, keepSeparate, sameThing } from '$lib/shelf/duplicates';
import { leaveOut, putBack } from '$lib/shelf/leftOut';
import { removeTile, restoreTile, unreferenced, type RemovedTile } from '$lib/shelf/tiles';
import { UNDO_TOAST_MS, undoAction } from '$lib/services/undoableToast';
import { cameraResult, tellScan } from '$lib/scan/camera/cameraResult.svelte';
import { readNextTag } from '$lib/scan/lookup';
import { locationStore } from '$lib/stores/locations.svelte';
import { showToast } from '$lib/stores/ui.svelte';
import { shelfAnalysis } from './shelfAnalysis.svelte';
import { shelfDuplicates } from './shelfDuplicates.svelte';
import { shelfSession, type ShelfSession } from './shelfSession.svelte';
import { shelfSubmit } from './shelfSubmit.svelte';
import { shelfThisIsIt } from './shelfThisIsIt.svelte';

export interface ShelfReviewDeps {
	session: Pick<ShelfSession, 'record' | 'update' | 'removePhotos'>;
	toast: (message: string, undo?: () => void) => void;
	warn: (message: string) => void;
}

function realDeps(): ShelfReviewDeps {
	return {
		// Read through the singleton at each use, so the session of the moment is the one changed.
		session: {
			get record() {
				return shelfSession.record;
			},
			update: (change) => shelfSession.update(change),
			removePhotos: (ids) => shelfSession.removePhotos(ids),
		},
		toast: (message, undo) =>
			showToast(message, 'success', UNDO_TOAST_MS, undo ? { action: undoAction(undo) } : undefined),
		warn: (message) => tellScan(message, 'warning'),
	};
}

export class ShelfReview {
	/** The "+n more" list of one card's existing candidates is open for this card. */
	moreFor = $state<string | null>(null);
	readonly scan: ReviewScan;
	readonly #deps: ShelfReviewDeps;

	constructor(deps: Partial<ShelfReviewDeps> = {}) {
		this.#deps = { ...realDeps(), ...deps };
		this.scan = new ReviewScan({
			lookups: {
				get: (id) => entities.get(id),
				holdersOf: (id) => entities.holdersOf(id),
				nextTag: readNextTag,
			},
			record: () => this.#deps.session.record,
			update: (change) => this.#deps.session.update(change),
			pathOf: (id) => locationStore.pathOf(id),
			lookup: (gtin) => barcodeApi.lookup(gtin),
			owned: async (gtin) => (await barcodeApi.items(gtin)).items[0]?.name ?? null,
			notify: (message, undo) => this.#deps.toast(message, undo),
			warn: (message) => this.#deps.warn(message),
			show: (result) => cameraResult.show(result),
			asking: () => this.moreFor !== null || shelfThisIsIt.open || shelfThisIsIt.loading,
		});
	}

	/** Same thing: leaves this card out as "same as card n"; Undo is Put back. */
	sameThing(cardId: string, earlierId: string): void {
		let done = false;
		this.#deps.session.update((r) => {
			done = sameThing(r, cardId, earlierId);
		});
		if (done) this.#deps.toast('Left out as the same thing.', () => this.putBack(cardId));
	}

	/** Two of them: the pair's warning is cleared. */
	keepSeparate(cardId: string, earlierId: string): void {
		this.#deps.session.update((r) => keepSeparate(r, cardId, earlierId));
	}

	/** It's a different item: the warning clears for the items shown; nothing else is stored. */
	dismissExisting(cardId: string): void {
		this.moreFor = null;
		this.#deps.session.update((r) => {
			const found = existingOf(r, shelfDuplicates.results, cardId);
			if (found)
				dismissExisting(
					r,
					cardId,
					found.all.map((c) => c.id)
				);
		});
	}

	/** Update this item on a candidate: the checklist opens. */
	async thisIsIt(cardId: string, candidate: DuplicateCandidate): Promise<void> {
		this.moreFor = null;
		await shelfThisIsIt.begin(cardId, candidate);
	}

	/** Apply on Submit all: the card goes to Left out; Undo is Put back. */
	applyThisIsIt(): void {
		const cardId = shelfThisIsIt.cardId;
		if (!cardId || !shelfThisIsIt.apply()) return;
		this.#deps.toast('Left out: it will update the item you already have.', () =>
			this.putBack(cardId)
		);
	}

	/** × on a card: it goes to Left out as "removed", with an Undo toast. */
	leaveCardOut(cardId: string): void {
		let left = false;
		this.#deps.session.update((r) => {
			left = leaveOut(r, cardId);
		});
		if (left) this.#deps.toast('Left out.', () => this.putBack(cardId));
	}

	putBack(cardId: string): void {
		this.#deps.session.update((r) => void putBack(r, cardId));
	}

	/** Send scans here: the next scan goes to this card. */
	markCard(cardId: string): void {
		this.#deps.session.update((r) => void markCard(r, cardId));
	}

	/** A name typed on a nameless card's row. */
	setName(cardId: string, name: string): void {
		this.#deps.session.update((r) => {
			const card = r.cards.find((c) => c.id === cardId);
			if (card) card.form.fields.name = { value: name, source: null, pills: [] };
		});
	}

	/**
	 * Remove a tile that gave no items, with Undo. Its photos leave the device only when the Undo
	 * is over (a reload before that leaves them to the session's end).
	 */
	removeTile(tileId: string): void {
		const { session, toast } = this.#deps;
		const record = session.record;
		const index = record?.tiles.findIndex((t) => t.id === tileId) ?? -1;
		if (!record || index < 0) return;
		const { createdAt } = record;
		const saved: RemovedTile = {
			tile: $state.snapshot(record.tiles[index]) as RemovedTile['tile'],
			index,
			marked: record.marks.tile === tileId,
		};
		session.update((r) => void removeTile(r, tileId));
		toast(`Removed tile ${index + 1}.`, () =>
			session.update((r) => {
				// Never into a session started since.
				if (r.createdAt === createdAt) restoreTile(r, saved);
			})
		);
		setTimeout(() => {
			const now = session.record;
			const { photoIds } = saved.tile;
			void session.removePhotos(now ? unreferenced(now, photoIds) : photoIds);
		}, UNDO_TOAST_MS + 1000);
	}

	/** Read a tile again (or for the first time). */
	async retryTile(tileId: string): Promise<void> {
		const result = await shelfAnalysis.retry(tileId);
		if (result === 'failed') this.#deps.warn("That tile still couldn't be read.");
		else if (result === 'empty') this.#deps.warn('Nothing found on that tile.');
	}

	/** Retry all: read every tile again that couldn't be read. */
	async retryFailedTiles(): Promise<void> {
		const { failed } = await shelfAnalysis.retryFailed();
		if (failed > 0)
			this.#deps.warn(
				failed === 1 ? "1 tile still couldn't be read." : `${failed} tiles still couldn't be read.`
			);
	}

	/** Add by hand: the tile becomes a card without a name. */
	async addByHand(tileId: string): Promise<void> {
		await shelfAnalysis.addByHand(tileId);
	}

	/** Retry a card's photos; true when everything is in and Done can open. */
	async retryPhotos(cardId: string): Promise<boolean> {
		return (await shelfSubmit.retryPhotos(cardId)) === 'done';
	}
}

export const shelfReview = new ShelfReview();
