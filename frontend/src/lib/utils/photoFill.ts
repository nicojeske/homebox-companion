/**
 * Fill empty fields from photos (spec #40): which suggestions the item page offers, and the
 * text each one saves. Pure: the workflow holds the state, the components draw it.
 */
import type { PhotoFillReplacements, PhotoFillSuggestions } from '$lib/api/itemFill';
import type { ItemDetail } from '$lib/types';
import { matchKey } from './tagMatch';

/** Photos the server looks at (primary first); mirrors `MAX_PHOTOS` in server/services/photo_fill.py. */
export const FILL_PHOTO_CAP = 4;

/** The suggestion keys that are Details rows, mapped to the row key they fill. */
const ROW_FIELDS = [
	'description',
	'manufacturer',
	'modelNumber',
	'serialNumber',
	'purchasePrice',
	'purchaseFrom',
	'notes',
] as const;

/** Row key (`itemRows`) -> the text "use" saves into that row. */
export type RowSuggestions = Record<string, string>;

/** Photos the AI would look at. */
export function fillPhotoCount(item: ItemDetail): number {
	return Math.min(item.attachments.filter((a) => a.type === 'photo').length, FILL_PHOTO_CAP);
}

/** The fillable fields the item has empty (same rule as the server's `empty_fields`). */
export function emptyFillFields(item: ItemDetail): string[] {
	const empty: string[] = ROW_FIELDS.filter((key) => {
		if (key === 'purchasePrice') return !item.purchasePrice;
		return !(item[key] ?? '').trim();
	});
	if (item.tags.length === 0) empty.push('tags');
	return empty;
}

/** The link shows when there is a photo to read (replacements need no empty field). */
export function canFillFromPhotos(item: ItemDetail): boolean {
	return fillPhotoCount(item) > 0;
}

/** The row-bound suggestions as row key -> input text (price as typed, e.g. `59.90`). */
export function rowSuggestions(suggestions: PhotoFillSuggestions): RowSuggestions {
	const rows: RowSuggestions = {};
	for (const key of ROW_FIELDS) {
		const value = suggestions[key];
		if (value === null || value === undefined) continue;
		const text = key === 'purchasePrice' ? Number(value).toFixed(2) : String(value).trim();
		if (text !== '' && !(key === 'purchasePrice' && Number(value) <= 0)) rows[key] = text;
	}
	return rows;
}

/** The replacements as row key (`name` is the card's) -> the new text; empty ones dropped. */
export function replacementRows(replacements: PhotoFillReplacements): RowSuggestions {
	const rows: RowSuggestions = {};
	for (const key of ['name', 'manufacturer', 'modelNumber', 'description'] as const) {
		const text = (replacements[key] ?? '').trim();
		if (text !== '') rows[key] = text;
	}
	return rows;
}

/** Suggested Tag names the item does not carry yet. */
export function openTagSuggestions(names: readonly string[], item: ItemDetail): string[] {
	const have = new Set(item.tags.map((tag) => matchKey(tag.name)));
	return names.filter((name) => !have.has(matchKey(name)));
}
