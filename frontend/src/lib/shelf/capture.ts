/**
 * Capture's actions on the session (spec #46): files become photos in the blob store and tiles
 * in the record. Limits are checked here so a file never reaches the store past them.
 */
import type { ShelfSession } from '$lib/workflows/shelfSession.svelte';
import {
	addPhotoToTile,
	addTile,
	checkFile,
	photoCount,
	removePhoto,
	type CaptureLimits,
} from './tiles';

export interface AddFilesOptions {
	limits: CaptureLimits;
	/** Add to this tile (+ photo); without it every file starts a new tile. */
	tileId?: string;
	/** A message for the person (a toast). */
	notify: (message: string) => void;
}

export async function addFiles(
	session: ShelfSession,
	files: readonly File[],
	{ limits, tileId, notify }: AddFilesOptions
): Promise<void> {
	let count = session.record ? photoCount(session.record) : 0;
	for (const file of files) {
		const problem = checkFile(file, count, limits);
		if (problem) {
			notify(problem);
			// Nothing after the count limit can fit: say it once and stop.
			if (count >= limits.maxImages) break;
			continue;
		}
		let photoId: string;
		try {
			photoId = await session.addPhoto(file);
		} catch {
			// The session says why (a toast); nothing after this one would store either.
			break;
		}
		let kept = false;
		session.update((r) => {
			kept = tileId ? addPhotoToTile(r, tileId, photoId) : (addTile(r, photoId), true);
		});
		if (!kept) {
			await session.removePhotos([photoId]);
			break;
		}
		count++;
	}
}

export async function removeTilePhoto(
	session: ShelfSession,
	tileId: string,
	photoId: string
): Promise<void> {
	let gone: string[] = [];
	session.update((r) => {
		gone = removePhoto(r, tileId, photoId);
	});
	await session.removePhotos(gone);
}
