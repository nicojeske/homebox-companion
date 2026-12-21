/**
 * Product barcode API: items carrying a barcode, and the UPCitemdb lookup.
 * The rules live on the server (`server/api/barcodes.py`, `server/services/barcode_lookup.py`).
 *
 * Both calls take a code as scanned or typed; the server normalises it to GTIN-13 (UPC-A and
 * UPC-E expanded and zero-prefixed) or keeps an EAN-8, and answers 422 for anything else.
 */

import { request } from './client';
import type { ItemPathSegment, ItemState } from '../types';

/** An item whose `Barcode` custom field holds the code. */
export interface BarcodeMatch {
	id: string;
	name: string;
	assetId: string | null;
	/** The primary photo's attachment id. */
	thumbnailId: string | null;
	archived: boolean;
	/** Location path from the top-level room down; empty when the item has none. */
	path: ItemPathSegment[];
	quantity?: number;
	/** Lent or gone, for the row's mini stamp (the server reads it on the device's date). */
	state?: ItemState;
}

export interface BarcodeMatches {
	/** The code as matched: GTIN-13, or EAN-8. */
	code: string;
	/** Every item carrying the code, archived items included. */
	items: BarcodeMatch[];
}

export type LookupStatus = 'hit' | 'miss' | 'limit_reached' | 'error';

export interface LookedUpProduct {
	title: string;
	brand: string | null;
	image_url: string | null;
	/** UPCitemdb's category path, e.g. "Office Supplies > … > Pens". */
	category: string | null;
	/** The manufacturer's model number; absent on hits cached before the server returned it. */
	model?: string | null;
	/** UPCitemdb's description; often empty, absent on older cached hits. */
	description?: string | null;
}

export interface BarcodeLookup {
	code: string;
	/** `limit_reached`: UPCitemdb's 100 lookups a day are used up. */
	status: LookupStatus;
	/** Set for a hit only. */
	product: LookedUpProduct | null;
	/** Served from the cache (hits are kept forever, misses for 30 days). */
	cached: boolean;
	/** When UPCitemdb gave this hit or miss (ISO 8601); null for limit reached and errors. */
	looked_up_at: string | null;
}

export const barcode = {
	/** Items whose `Barcode` field equals the code exactly, archived included. 422: not a product barcode. */
	items: (code: string, signal?: AbortSignal) =>
		request<BarcodeMatches>(`/barcode/${encodeURIComponent(code)}/items`, { signal }),

	/**
	 * Look the code up on UPCitemdb through the server's cache. `refresh` (Look up again) skips
	 * the cache once and replaces the entry. 422: not a product barcode.
	 */
	lookup: (
		code: string,
		{ refresh = false, signal }: { refresh?: boolean; signal?: AbortSignal } = {}
	) =>
		request<BarcodeLookup>(
			`/barcode/${encodeURIComponent(code)}/lookup${refresh ? '?refresh=true' : ''}`,
			{ signal }
		),
};
