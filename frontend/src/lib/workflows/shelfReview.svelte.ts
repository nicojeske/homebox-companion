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
import { isAdded, rememberNumber, type GiveBack } from '$lib/shelf/numbers';
import { removeTile, restoreTile, unreferenced, type RemovedTile } from '$lib/shelf/tiles';
import type { ShelfSessionRecord } from '$lib/services/shelfSessionStore';
import { UNDO_TOAST_MS } from '$lib/services/undoableToast';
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
	/** Submit all is writing this card now. */
	busy: (cardId: string) => boolean;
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
			showToast(
				message,
				'success',
				UNDO_TOAST_MS,
				undo ? { action: { label: 'Undo', run: undo } } : undefined
			),
		warn: (message) => tellScan(message, 'warning'),
		busy: (cardId) => shelfSubmit.busy(cardId),
	};
}

export class ShelfReview {
	#moreFor = $state<string | null>(null);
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
			notify: (message, undo) => this.#deps.toast(message, undo),
			warn: (message) => this.#deps.warn(message),
			show: (result) => cameraResult.show(result),
			asking: () => this.#moreFor !== null || shelfThisIsIt.open || shelfThisIsIt.loading,
			busy: (cardId) => this.#deps.busy(cardId),
		});
	}

	/** The card whose "+n more" list of existing candidates is open. */
	get moreFor(): string | null {
		return this.#moreFor;
	}

	openExisting(cardId: string): void {
		this.#moreFor = cardId;
	}

	closeExisting(): void {
		this.#moreFor = null;
	}

	/**
	 * A card Submit all is writing, or has written, can't change or leave the list any more: the
	 * item would not have the change, or its photos would never go up. True, with a toast.
	 */
	#held(cardId: string): boolean {
		const record = this.#deps.session.record;
		const at = record?.cards.findIndex((c) => c.id === cardId) ?? -1;
		if (!record || at < 0) return false;
		const added = isAdded(record, cardId);
		if (!added && !this.#deps.busy(cardId)) return false;
		this.#deps.warn(`Card ${at + 1} is ${added ? 'added already' : 'being added'}`);
		return true;
	}

	/** `leave` takes the card off the list; the Undo puts it back with the tag it held. */
	#leaveOut(cardId: string, message: string, leave: (r: ShelfSessionRecord) => boolean): void {
		if (this.#held(cardId)) return;
		let left = false;
		let giveBack: GiveBack = () => {};
		this.#deps.session.update((r) => {
			giveBack = rememberNumber(r, cardId);
			left = leave(r);
		});
		if (!left) return;
		this.#deps.toast(message, () => {
			if (this.putBack(cardId)) this.#deps.session.update(giveBack);
		});
	}

	/** Same thing: leaves this card out as "same as card n", with Undo. */
	sameThing(cardId: string, earlierId: string): void {
		if (this.#held(earlierId)) return;
		this.#leaveOut(cardId, 'Left out as the same thing.', (r) => sameThing(r, cardId, earlierId));
	}

	/** Two of them: the pair's warning is cleared. */
	keepSeparate(cardId: string, earlierId: string): void {
		this.#deps.session.update((r) => keepSeparate(r, cardId, earlierId));
	}

	/** It's a different item: the warning clears for the items shown; nothing else is stored. */
	dismissExisting(cardId: string): void {
		this.closeExisting();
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
		this.closeExisting();
		if (this.#held(cardId)) return;
		await shelfThisIsIt.begin(cardId, candidate);
	}

	/** Apply on Submit all: the card goes to Left out; Undo is Put back. */
	applyThisIsIt(): void {
		const cardId = shelfThisIsIt.cardId;
		if (cardId && this.#held(cardId)) return shelfThisIsIt.close();
		if (!cardId || !shelfThisIsIt.apply()) return;
		this.#deps.toast('Left out: it will update the item you already have.', () =>
			this.putBack(cardId)
		);
	}

	/** × on a card: it goes to Left out as "removed", with an Undo toast that also gives it its tag back. */
	leaveCardOut(cardId: string): void {
		this.#leaveOut(cardId, 'Left out.', (r) => leaveOut(r, cardId));
	}

	/** False when it is not left out any more, or can't come back right now. */
	putBack(cardId: string): boolean {
		const reason = this.#deps.session.record?.leftOut.find((e) => e.id === cardId)?.reason;
		// The card it was merged into is being written with what it got from this one.
		if (reason?.kind === 'same' && this.#deps.busy(reason.cardId)) {
			this.#deps.warn('The card it is the same as is being added: try again in a moment');
			return false;
		}
		if (this.#deps.busy(cardId)) {
			this.#deps.warn('That item is being updated');
			return false;
		}
		let back = false;
		this.#deps.session.update((r) => {
			back = putBack(r, cardId);
		});
		return back;
	}

	/** Send scans here: the next scan goes to this card. */
	markCard(cardId: string): void {
		if (this.#held(cardId)) return;
		this.#deps.session.update((r) => void markCard(r, cardId));
	}

	/** A name typed on a nameless card's row. */
	setName(cardId: string, name: string): void {
		if (this.#held(cardId)) return;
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
		toast(`Removed tile ${index + 1}.`, () => {
			clearTimeout(dropPhotos);
			session.update((r) => {
				// Never into a session started since.
				if (r.createdAt === createdAt) restoreTile(r, saved);
			});
		});
		const dropPhotos = setTimeout(() => {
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
