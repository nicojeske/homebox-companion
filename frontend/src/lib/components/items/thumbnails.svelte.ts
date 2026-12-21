/**
 * Item thumbnails for lists (the shared item row): blob URLs fetched once per photo and shared by
 * every row that shows it. Keyed by the photo's attachment id, so a new primary photo loads anew.
 * Keeps the newest `MAX_THUMBNAILS`; older ones are revoked (a row still showing one falls back to
 * the stand-in tile until it asks again).
 */
import { items as itemsApi } from '$lib/api/items';

export const MAX_THUMBNAILS = 400;

const urls = $state<Record<string, string>>({});
// eslint-disable-next-line svelte/prefer-svelte-reactivity -- bookkeeping beside the reactive urls, not state
const revokers = new Map<string, () => void>();
// eslint-disable-next-line svelte/prefer-svelte-reactivity -- bookkeeping beside the reactive urls, not state
const asked = new Set<string>();

function load(itemId: string, thumbnailId: string): void {
	itemsApi
		.getThumbnail(itemId, thumbnailId, { width: 256 })
		.then((res) => {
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
			asked.delete(thumbnailId);
		});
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
