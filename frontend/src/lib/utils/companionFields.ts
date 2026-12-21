/**
 * Names of the Homebox text custom fields the companion itself writes on an item. Mirrors
 * `server/services/product_barcodes.py` (BARCODE_FIELD, STATE_FIELDS): change both together.
 */

/** The item's product barcode (GTIN-13, or EAN-8). */
export const BARCODE_FIELD = 'Barcode';

/** The item state (spec #40, States in Homebox); dates are `YYYY-MM-DD` text. */
export const LENT_TO_FIELD = 'Lent to';
export const LENT_SINCE_FIELD = 'Lent since';
export const DUE_BACK_FIELD = 'Due back';
export const GONE_REASON_FIELD = 'Gone reason';
export const GONE_DATE_FIELD = 'Gone date';

/** Every state field: shown on the status card, never as a Details row on the item page. */
export const STATE_FIELDS: readonly string[] = [
	LENT_TO_FIELD,
	LENT_SINCE_FIELD,
	DUE_BACK_FIELD,
	GONE_REASON_FIELD,
	GONE_DATE_FIELD,
];
