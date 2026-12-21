/**
 * The item picker's pure parts (spec #39, Tag an existing item): the row shape, the default
 * ranking (not-Tagged first), the default mark ("not tagged") and the replace question. The
 * picker takes each of these as a parameter, so "Put on an existing item" (barcodes) can bring
 * its own ranking, mark and question.
 */
import type { ItemSearchResult, RecentItem } from '$lib/types';
import { overlap, significantWords } from '$lib/scan/similarNames';
import { locationStore } from '$lib/stores/locations.svelte';
import { isTagged } from '$lib/utils/assetId';

export interface PickerItem {
	id: string;
	name: string;
	/** The call number as Homebox holds it; null for none. */
	assetId: string | null;
	thumbnailId: string | null;
	/** One line under the name: the location (path). */
	sub: string;
}

/** Orders a result list; must not mutate it. `query` is what the user typed ('' = recent items). */
export type PickerRank = (items: readonly PickerItem[], query: string) => PickerItem[];

/** The mark drawn on a row, or null for none. */
export type PickerMark = (item: PickerItem) => string | null;

/** A question to answer before a pick goes through; null = pick straight away. */
export interface PickerConfirm {
	title: string;
	message: string;
	confirmLabel: string;
}
export type PickerConfirmFor = (item: PickerItem) => PickerConfirm | null;

/** Default ranking: items that are not Tagged first, each group keeping its incoming order. */
export const notTaggedFirst: PickerRank = (items) => [
	...items.filter((i) => !isTagged(i.assetId)),
	...items.filter((i) => isTagged(i.assetId)),
];

/** Default mark: "not tagged" on an item that carries no tag number. */
export const notTaggedMark: PickerMark = (item) => (isTagged(item.assetId) ? null : 'not tagged');

/** The question for tagging: a Tagged item gives up its old tag, which becomes spare. */
export function replaceQuestion(newAssetId: string): PickerConfirmFor {
	return (item) =>
		isTagged(item.assetId)
			? {
					title: `Replace ${item.assetId} with ${newAssetId}?`,
					message: 'The old tag becomes spare.',
					confirmLabel: 'Replace',
				}
			: null;
}

/**
 * A search result as a row. A search result names only its direct location; `pathOf` (by
 * default the loaded location tree) gives the whole path, as the recent list shows.
 */
export function fromSearch(
	r: ItemSearchResult,
	pathOf: (locationId: string) => string | undefined = (id) => locationStore.pathOf(id)
): PickerItem {
	const location = r.location;
	return {
		id: r.id,
		name: r.name,
		assetId: r.assetId ?? null,
		thumbnailId: r.thumbnailId ?? null,
		sub: (location && (pathOf(location.id) ?? location.name)) || '',
	};
}

export function fromRecent(r: RecentItem): PickerItem {
	return {
		id: r.id,
		name: r.name,
		assetId: r.assetId,
		thumbnailId: r.thumbnailId,
		sub: r.path.map((s) => s.name).join(' › '),
	};
}

/**
 * Ranking for "Put on an existing item": items whose name shares significant words with the
 * looked-up product title come first (most shared words first), the rest keep their incoming
 * order. Without a title it leaves the order alone.
 */
export function titleMatchFirst(
	title: string | null | undefined,
	brand?: string | null
): PickerRank {
	const words = title ? significantWords(title, brand) : [];
	if (words.length === 0) return (items) => [...items];
	return (items) =>
		items
			.map((item, index) => ({ item, index, score: overlap(item.name, words) }))
			.sort((a, b) => b.score - a.score || a.index - b.index)
			.map((entry) => entry.item);
}

/** The question for a barcode: an item that carries another one gives it up. */
export function replaceBarcodeQuestion(oldCode: string, newCode: string) {
	return {
		title: `Replace barcode ${oldCode}?`,
		message: `This item will carry ${newCode} instead. Undo is offered right after.`,
		confirmLabel: 'Replace',
	};
}
