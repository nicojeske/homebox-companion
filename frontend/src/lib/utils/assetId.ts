/**
 * The Asset ID rule (ADR 0002, `docs/adr/0002-asset-id-ceiling.md`).
 *
 * Asset IDs 000-001 to 998-999 (1 to 998,999) are tag numbers: the numbers
 * printed on asset tags. 999-000 and up is Homebox's automatic zone. An item
 * is Tagged exactly when its asset ID is a tag number, so 0, -1 and anything
 * at or above 999-000 mean not Tagged.
 *
 * The server twin is `server/services/asset_ids.py`. Both are tested against
 * the same case table (`assetIdCases.json`) so they cannot drift.
 */

import sharedMessages from './sharedMessages.json';

/** The highest tag number, 998-999. */
export const TAG_NUMBER_MAX = 998_999;

/** The first automatic asset ID, 999-000. No tag number is written at or above it. */
export const AUTOMATIC_ZONE_START = 999_000;

// The shapes the server's `normalize_asset_id` accepts, and only those: the compact
// tag form ("a1281", "a 123123", "a123-123"), Homebox's printed form ("001-281",
// "1-110") and a plain number ("1281").
const COMPACT_RE = /^a[-\s]?(\d[\d-]*)$/i;
const DASHED_RE = /^(\d{1,3})\s*-\s*(\d{1,3})$/;
const PLAIN_RE = /^(\d+)$/;

/**
 * An asset ID as a number. Takes a number, Homebox's printed form (`"001-281"`,
 * or `""` for no asset ID), the compact form (`"a1281"`) or a plain number.
 * Empty and unreadable values (`"123-456-789"`) are 0, Homebox's "no asset ID",
 * exactly as on the server (the shared `assetIdCases.json`).
 */
export function assetIdNumber(value: number | string | null | undefined): number {
	if (typeof value === 'number') return Number.isInteger(value) ? value : 0;
	const text = (value ?? '').trim();
	const compact = COMPACT_RE.exec(text);
	if (compact) return parseInt(compact[1].replace(/-/g, ''), 10);
	const dashed = DASHED_RE.exec(text);
	if (dashed) return parseInt(dashed[1] + dashed[2], 10);
	const plain = PLAIN_RE.exec(text);
	return plain ? parseInt(plain[1], 10) : 0;
}

/** Whether an asset ID is a tag number (1 to 998,999), i.e. its holder is Tagged. */
export function isTagged(value: number | string | null | undefined): boolean {
	const id = assetIdNumber(value);
	return id >= 1 && id <= TAG_NUMBER_MAX;
}

/**
 * Format an asset ID the same way Homebox does: `%03d-%03d` on `id / 1000`
 * and `id % 1000` (e.g. 85 -> "000-085", 123123 -> "123-123").
 */
export function formatAssetId(id: number): string {
	const high = Math.floor(id / 1000);
	const low = id % 1000;
	return `${String(high).padStart(3, '0')}-${String(low).padStart(3, '0')}`;
}

/** The compact form a tag's Data Matrix encodes: 1281 -> "a1281", no leading zeros. */
export function compactAssetId(id: number): string {
	return `a${id}`;
}

/** The server's wording for an Asset ID in the automatic zone (`sharedMessages.json`). */
export const ZONE_REFUSAL = sharedMessages.automaticZone;

/**
 * Why an Asset ID may not be written without asking the server, or `null`.
 * Only the automatic zone can be decided locally; whether another item or
 * location holds the number takes the server's `/items/asset-id-check`.
 */
export function zoneRefusal(value: number | string | null | undefined): string | null {
	return assetIdNumber(value) >= AUTOMATIC_ZONE_START ? ZONE_REFUSAL : null;
}
