/**
 * Item thumbnails for lists (the shared item row): blob URLs fetched once per photo and shared by
 * every row that shows it. Keyed by the photo's attachment id, so a new primary photo loads anew.
 * Keeps the newest `MAX_THUMBNAILS`; older ones are revoked (a row still showing one falls back to
 * the stand-in tile until it asks again). Sign-out revokes them all (`resetThumbnails`).
 */
import { items as itemsApi } from '$lib/api/items';

export const MAX_THUMBNAILS = 400;

const urls = $state<Record<string, string>>({});
// eslint-disable-next-line svelte/prefer-svelte-reactivity -- bookkeeping beside the reactive urls, not state
const revokers = new Map<string, () => void>();
// eslint-disable-next-line svelte/prefer-svelte-reactivity -- bookkeeping beside the reactive urls, not state
const asked = new Set<string>();
/** Bumped by `resetThumbnails`, so a load that answers after it is dropped. */
let generation = 0;

function load(itemId: string, thumbnailId: string): void {
	const mine = generation;
	itemsApi
		.getThumbnail(itemId, thumbnailId, { width: 256 })
		.then((res) => {
			if (mine !== generation) {
				res.revoke();
				return;
			}
			revokers.set(thumbnailId, res.revoke);
			urls[thumbnailId] = res.url;
			while (revokers.size > MAX_THUMBNAILS) {
				const [oldest, revoke] = revokers.entries().next().value as [string, () => void];
				revokers.delete(oldest);
				asked.delete(oldest);
				delete urls[oldest];
				revoke();
			}
		})
		.catch(() => {
			// The stand-in tile stays; ask again next time the row shows.
			if (mine === generation) asked.delete(thumbnailId);
		});
}

/** Sign-out: revoke every blob URL and forget them (the next user's photos load anew). */
export function resetThumbnails(): void {
	generation++;
	for (const revoke of revokers.values()) revoke();
	revokers.clear();
	asked.clear();
	for (const id of Object.keys(urls)) delete urls[id];
}

/** The item's thumbnail URL, or null while it loads or when it has no photo. Starts the load. */
export function thumbnailUrl(itemId: string, thumbnailId: string | null): string | null {
	if (!thumbnailId) return null;
	const url = urls[thumbnailId];
	if (url) return url;
	if (!asked.has(thumbnailId)) {
		asked.add(thumbnailId);
		// Outside the render that asked: loading writes state.
		queueMicrotask(() => load(itemId, thumbnailId));
	}
	return null;
}
