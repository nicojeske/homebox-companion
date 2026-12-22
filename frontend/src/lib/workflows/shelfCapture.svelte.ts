/**
 * What Capture does to the session (spec #46) besides taking photos (`lib/shelf/capture.ts`):
 * switching a tile's kind, marking the tile that gets the next scan, removing a tile and its
 * photos, and the scan (`CaptureScan`) with its real lookups. The page only draws and forwards;
 * the session record is only changed through `shelfSession.update`.
 */
import { entities } from '$lib/api/entities';
import { CaptureScan } from '$lib/shelf/captureScan.svelte';
import { markTile, removeTile, setTileKind } from '$lib/shelf/tiles';
import type { ShelfTileRecord } from '$lib/services/shelfSessionStore';
import { UNDO_TOAST_MS } from '$lib/services/undoableToast';
import { locationStore } from '$lib/stores/locations.svelte';
import { showToast } from '$lib/stores/ui.svelte';
import { printerSettings } from './printerSettings.svelte';
import { shelfSession } from './shelfSession.svelte';

export class ShelfCapture {
	readonly scan = new CaptureScan({
		lookups: {
			get: (id) => entities.get(id),
			holdersOf: (id) => entities.holdersOf(id),
			nextTag: async () => {
				await printerSettings.ensureLoaded();
				return printerSettings.state?.next_tag_number ?? null;
			},
		},
		record: () => shelfSession.record,
		update: (change) => shelfSession.update(change),
		setLocation: (id) => shelfSession.setLocation(id),
		location: () => shelfSession.location,
		pathOf: (id) => locationStore.pathOf(id),
		notify: (message, undo) =>
			showToast(
				message,
				'success',
				UNDO_TOAST_MS,
				undo ? { action: { label: 'Undo', run: undo } } : {}
			),
		warn: (message) => showToast(message, 'warning'),
	});

	/** Switch a tile between one thing and several things; false (and a toast) when it cannot. */
	setKind(tileId: string, kind: ShelfTileRecord['kind']): boolean {
		let ok = true;
		shelfSession.update((r) => {
			ok = setTileKind(r, tileId, kind);
		});
		if (!ok) showToast('Remove the extra photos first: several things takes one photo.', 'warning');
		return ok;
	}

	/** Send scans here: the next scan goes to this tile. */
	markTile(tileId: string): void {
		shelfSession.update((r) => void markTile(r, tileId));
	}

	/** The tile goes with its cards, and its photos that nothing else holds. */
	dropTile(tileId: string): void {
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
