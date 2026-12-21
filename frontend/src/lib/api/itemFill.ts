/** "Suggest from photos" (specs #40, #45): suggestions and replacements only, nothing is written. */

import { request } from './client';
import { buildVisionHeaders } from './vision';

export interface PhotoFillSuggestions {
	description: string | null;
	manufacturer: string | null;
	modelNumber: string | null;
	serialNumber: string | null;
	purchasePrice: number | null;
	purchaseFrom: string | null;
	notes: string | null;
	/** Tag names: existing Tags the AI picked, then new names. */
	tags: string[];
}

/** Photo fix (spec #45): the AI's value for a filled field, only where it differs from the item's. */
export interface PhotoFillReplacements {
	name: string | null;
	manufacturer: string | null;
	modelNumber: string | null;
	description: string | null;
}

export interface PhotoFillResponse {
	photoCount: number;
	replacements: PhotoFillReplacements;
	suggestions: PhotoFillSuggestions;
}

/** Vision analysis of a call can take a while (up to 4 photos, then the model). */
const FILL_TIMEOUT_MS = 180_000;

export const itemFill = {
	fromPhotos: async (itemId: string, signal?: AbortSignal) =>
		request<PhotoFillResponse>(
			`/items/${encodeURIComponent(itemId)}/fill-from-photos?mode=replace`,
			{
				method: 'POST',
				headers: await buildVisionHeaders(), // demo mode sends its field preferences here
				signal,
				timeout: FILL_TIMEOUT_MS,
			}
		),
};
