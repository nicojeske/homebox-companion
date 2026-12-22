/**
 * What Capture does to the session (spec #46) besides taking photos (`lib/shelf/capture.ts`):
 * switching a tile's kind, taking its barcode off, marking the tile that gets the next scan, removing a tile and its
 * photos, and the scan (`CaptureScan`) with its real lookups. The page only draws and forwards;
 * the session record is only changed through `shelfSession.update`.
 */
import { entities } from '$lib/api/entities';
import { cameraResult, tellScan } from '$lib/scan/camera/cameraResult.svelte';
import { readNextTag } from '$lib/scan/lookup';
import { CaptureScan } from '$lib/shelf/captureScan.svelte';
import {
	markTile,
	removeTile,
	restoreCodes,
	setTileKind,
	tileCodes,
	type TileCodes,
} from '$lib/shelf/tiles';
import type { ShelfTileRecord } from '$lib/services/shelfSessionStore';
import { UNDO_TOAST_MS } from '$lib/services/undoableToast';
import { locationStore } from '$lib/stores/locations.svelte';
import { showToast } from '$lib/stores/ui.svelte';
import { shelfSession } from './shelfSession.svelte';
import { shelfSubmit } from './shelfSubmit.svelte';

function notify(message: string, undo?: () => void): void {
	showToast(
		message,
		'success',
		UNDO_TOAST_MS,
		undo ? { action: { label: 'Undo', run: undo } } : {}
	);
}

export class ShelfCapture {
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
		notify,
		warn: (message) => tellScan(message, 'warning'),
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

	#restore(tileId: string, saved: TileCodes): void {
		shelfSession.update((r) => restoreCodes(r, tileId, saved));
	}

	/** Send scans here: the next scan goes to this tile. */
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
