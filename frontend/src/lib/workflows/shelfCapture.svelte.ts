/**
 * What Capture does to the session (spec #46) besides taking photos (`lib/shelf/capture.ts`):
 * switching a tile's kind, taking its tag or barcode off, marking the tile that gets the next scan,
 * removing a photo, removing a tile and its photos, and the scan (`CaptureScan`) with its real lookups. The page only draws and forwards;
 * the session record is only changed through `shelfSession.update`.
 */
import { entities } from '$lib/api/entities';
import { cameraResult } from '$lib/scan/camera/cameraResult.svelte';
import { readNextTag } from '$lib/scan/lookup';
import { CaptureScan } from '$lib/shelf/captureScan.svelte';
import {
	markTile,
	removePhoto,
	removeTile,
	restoreCodes,
	setTileKind,
	tileCodes,
	unreferenced,
	type TileCodes,
} from '$lib/shelf/tiles';
import type { ShelfTileRecord } from '$lib/services/shelfSessionStore';
import { UNDO_TOAST_MS, notify } from '$lib/services/undoableToast';
import { locationStore } from '$lib/stores/locations.svelte';
import { dismissToast, showToast } from '$lib/stores/ui.svelte';
import { shelfSession } from './shelfSession.svelte';
import { shelfSubmit } from './shelfSubmit.svelte';

export class ShelfCapture {
	/** The last scan toast: the next one takes its place, so two never cover the buttons. */
	#scanToast: number | null = null;

	#say(toast: () => number): void {
		if (this.#scanToast !== null) dismissToast(this.#scanToast);
		this.#scanToast = toast();
	}

	readonly scan = new CaptureScan({
		lookups: {
			get: (id) => entities.get(id),
			holdersOf: (id) => entities.holdersOf(id),
			nextTag: readNextTag,
		},
		record: () => shelfSession.record,
		update: (change) => shelfSession.update(change),
		setLocation: (id) => shelfSession.setLocation(id),
		location: () => shelfSession.location,
		pathOf: (id) => locationStore.pathOf(id),
		notify: (message, undo) => this.#say(() => notify(message, undo)),
		warn: (message) => {
			if (!cameraResult.show({ tone: 'fail', text: message }))
				this.#say(() => showToast(message, 'warning'));
		},
		show: (result) => cameraResult.show(result),
	});

	/**
	 * Switch a tile between one thing and several things; false (and a toast) when it cannot.
	 * Codes the switch drops are named, with Undo.
	 */
	setKind(tileId: string, kind: ShelfTileRecord['kind']): boolean {
		let ok = true;
		let dropped: { saved: TileCodes; position: number } | null = null;
		shelfSession.update((r) => {
			const at = r.tiles.findIndex((t) => t.id === tileId);
			const saved = at < 0 ? null : tileCodes(r, r.tiles[at]);
			ok = setTileKind(r, tileId, kind);
			if (ok && kind === 'several' && (saved?.number || saved?.barcode))
				dropped = { saved, position: at + 1 };
		});
		if (!ok) showToast('Remove the extra photos first: several things takes one photo.', 'warning');
		if (dropped) {
			const { saved, position }: { saved: TileCodes; position: number } = dropped;
			const codes = [
				saved.number && `tag ${saved.number}`,
				saved.barcode && `product barcode ${saved.barcode}`,
			].filter(Boolean);
			notify(`Tile ${position}: removed ${codes.join(' and ')} (not for several things)`, () =>
				this.#restore(tileId, saved)
			);
		}
		return ok;
	}

	/** Takes the product barcode off a tile, with Undo. */
	removeBarcode(tileId: string): void {
		const record = shelfSession.record;
		const at = record?.tiles.findIndex((t) => t.id === tileId) ?? -1;
		if (!record || at < 0 || !record.tiles[at].barcode) return;
		const saved = tileCodes(record, record.tiles[at]);
		shelfSession.update((r) => {
			const tile = r.tiles.find((t) => t.id === tileId);
			if (tile) tile.barcode = null;
		});
		notify(`Tile ${at + 1}: removed product barcode ${saved.barcode}`, () =>
			// Removing the barcode moved no mark: Undo leaves it where it is now.
			this.#restore(tileId, { ...saved, marked: false })
		);
	}

	/** Takes the tag number off a tile, with Undo: the way to replace it, as a scan never does. */
	removeTag(tileId: string): void {
		const record = shelfSession.record;
		const at = record?.tiles.findIndex((t) => t.id === tileId) ?? -1;
		if (!record || at < 0 || !record.tiles[at].number) return;
		const saved = tileCodes(record, record.tiles[at]);
		shelfSession.update((r) => {
			const tile = r.tiles.find((t) => t.id === tileId);
			if (!tile) return;
			tile.number = null;
			tile.moveFrom = null;
		});
		notify(`Tile ${at + 1}: removed tag ${saved.number}`, () =>
			this.#restore(tileId, { ...saved, marked: false })
		);
	}

	/**
	 * Removes one of several photos of an unread tile, with Undo back to its place. The file
	 * leaves the device only when the Undo is over.
	 */
	removePhoto(tileId: string, photoId: string): void {
		const record = shelfSession.record;
		const tile = record?.tiles.find((t) => t.id === tileId);
		const index = tile?.photoIds.indexOf(photoId) ?? -1;
		if (!record || !tile || index < 0 || tile.photoIds.length < 2) return;
		const { createdAt } = record;
		const position = record.tiles.indexOf(tile) + 1;
		shelfSession.update((r) => void removePhoto(r, tileId, photoId));
		const drop = setTimeout(() => {
			const now = shelfSession.record;
			void shelfSession.removePhotos(now ? unreferenced(now, [photoId]) : [photoId]);
		}, UNDO_TOAST_MS + 1000);
		notify(`Removed a photo from tile ${position}.`, () => {
			clearTimeout(drop);
			shelfSession.update((r) => {
				const now = r.createdAt === createdAt && r.tiles.find((t) => t.id === tileId);
				if (now && !now.analysed && !now.photoIds.includes(photoId))
					now.photoIds.splice(index, 0, photoId);
			});
		});
	}

	#restore(tileId: string, saved: TileCodes): void {
		shelfSession.update((r) => restoreCodes(r, tileId, saved));
	}

	/** Send scans here: the next scan goes to this tile, and its actions show. */
	markTile(tileId: string): void {
		shelfSession.update((r) => void markTile(r, tileId));
	}

	/** The tile goes with its cards, and its photos that nothing else holds. */
	dropTile(tileId: string): void {
		// Submit all goes on while Capture shows: the item being made still needs its card.
		const cards = shelfSession.record?.cards.filter((c) => c.tileId === tileId) ?? [];
		if (cards.some((c) => shelfSubmit.busy(c.id))) {
			showToast('An item of this tile is being added: try again in a moment', 'warning');
			return;
		}
		let photos: string[] = [];
		shelfSession.update((r) => {
			photos = removeTile(r, tileId);
		});
		void shelfSession.removePhotos(photos);
	}

	/** Change the shelf (the picker's choice); the cards that followed the old shelf follow it. */
	async setLocation(id: string): Promise<void> {
		await shelfSession.setLocation(id);
	}
}

export const shelfCapture = new ShelfCapture();
