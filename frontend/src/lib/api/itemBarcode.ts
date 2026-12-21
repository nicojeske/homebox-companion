/**
 * Write an item's product barcode (the `Barcode` custom field), and undo that write.
 * Rules live on the server (`server/api/item_barcode.py`).
 */

import { request } from './client';

/** The answer to writing a barcode: what was written, and what the item carried before. */
export interface BarcodeWrite {
	/** The barcode as stored: GTIN-13, or EAN-8. */
	code: string;
	/** The previous value; null = the item had no Barcode field. For `restoreBarcode`. */
	previousCode: string | null;
}

export const itemBarcode = {
	/** 409 when the item carries a different barcode and `replace` is not set. */
	put: (itemId: string, code: string, options: { replace?: boolean; signal?: AbortSignal } = {}) =>
		request<BarcodeWrite>(`/items/${itemId}/barcode`, {
			method: 'POST',
			body: JSON.stringify({ code, replace: options.replace ?? false }),
			signal: options.signal,
		}),

	/** Undo `put`: 409 when the item's barcode changed since. */
	restore: (itemId: string, write: BarcodeWrite, signal?: AbortSignal) =>
		request<{ message: string }>(`/items/${itemId}/barcode/restore`, {
			method: 'POST',
			body: JSON.stringify({ code: write.code, previousCode: write.previousCode }),
			signal,
		}),
};
