/**
 * The code recogniser: one parser for everything a scan or a typed query can
 * be, shared by the router, the camera and typed codes.
 *
 * Kinds:
 * - `asset`: Homebox `/a/{id}`, compact `a1281` / `a1-281` / `a001281`, the
 *   printed `001-281`. Normalised to `NNN-NNN` (see `assetId.ts`).
 * - `entity`: Homebox 0.26 entity URL `/item/{uuid}` (an item or a location).
 * - `location`: `/location/{uuid}` and `l{uuid}`.
 * - `barcode`: digits only, EAN-13 / EAN-8 / UPC-A / UPC-E length with a valid
 *   check digit (UPC-E checked after expanding to UPC-A). Carries its GTIN-13
 *   form; EAN-8 stays 8 digits.
 * - `unknown`: anything else, including a bare number that fails the check.
 *
 * `resolveQrUrl` (see `qrUrl.ts`) is called first to follow shortened URLs;
 * its output (or the raw scanned text for non-URL codes) is what this module
 * expects.
 */

import { assetIdNumber, formatAssetId } from './assetId';

export type BarcodeFormat = 'ean13' | 'ean8' | 'upca' | 'upce';

export type ScannedCode =
	| { kind: 'location'; locationId: string }
	| { kind: 'entity'; entityId: string; raw: string }
	| { kind: 'asset'; assetId: string }
	| { kind: 'barcode'; gtin: string; format: BarcodeFormat; raw: string }
	| { kind: 'unknown'; raw: string };

/** What makes a code the same code: its kind and its id (`raw` is not on every kind). */
export function codeKey(code: ScannedCode): string {
	switch (code.kind) {
		case 'asset':
			return `asset:${code.assetId}`;
		case 'location':
			return `location:${code.locationId}`;
		case 'entity':
			return `entity:${code.entityId}`;
		case 'barcode':
			return `barcode:${code.gtin}`;
		case 'unknown':
			return `unknown:${code.raw}`;
	}
}

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const LEGACY_LOCATION_RE = /\/location\/([0-9a-f-]+)(?:[/?#]|$)/i;
const ENTITY_RE = new RegExp(`/item/(${UUID})(?:[/?#]|$)`, 'i');
const LEGACY_ASSET_RE = /\/a\/([^\s/?#]+)/;
const COMPACT_LOCATION_RE = new RegExp(`^l[-\\s]?(${UUID})$`, 'i');
const COMPACT_ASSET_RE = /^a[-\s]?(\d[\d-]*)$/i;
// The printed `%03d-%03d` form with no leading "a" - 1-3 digits per side so a
// bare year range like "2024-2025" (4 digits per side) doesn't get mistaken
// for an asset tag. A bare number with no dash at all (e.g. "1110") is never
// an asset ID: it is a barcode if the check digit holds, else plain text.
const DASHED_ASSET_RE = /^(\d{1,3})\s*-\s*(\d{1,3})$/;
const DIGITS_RE = /^\d+$/;

/** Mod-10 check shared by EAN-13, EAN-8 and UPC-A: weights 3,1,3,1... from the right of the body. */
function hasValidCheckDigit(digits: string): boolean {
	let sum = 0;
	for (let i = 0; i < digits.length - 1; i++) {
		const fromRight = digits.length - 2 - i;
		sum += Number(digits[i]) * (fromRight % 2 === 0 ? 3 : 1);
	}
	return (10 - (sum % 10)) % 10 === Number(digits[digits.length - 1]);
}

/** Expand an 8-digit UPC-E (number system 0 or 1) to its 12-digit UPC-A, or null. */
function expandUpcE(upce: string): string | null {
	if (upce[0] !== '0' && upce[0] !== '1') return null;
	const [ns, a, b, c, d, e, x] = upce;
	const check = upce[7];
	let body: string;
	if (x === '0' || x === '1' || x === '2') body = `${a}${b}${x}0000${c}${d}${e}`;
	else if (x === '3') body = `${a}${b}${c}00000${d}${e}`;
	else if (x === '4') body = `${a}${b}${c}${d}00000${e}`;
	else body = `${a}${b}${c}${d}${e}0000${x}`;
	return `${ns}${body}${check}`;
}

function parseBarcode(digits: string): ScannedCode | null {
	const raw = digits;
	if (digits.length === 13 && hasValidCheckDigit(digits)) {
		return { kind: 'barcode', gtin: digits, format: 'ean13', raw };
	}
	if (digits.length === 12 && hasValidCheckDigit(digits)) {
		return { kind: 'barcode', gtin: `0${digits}`, format: 'upca', raw };
	}
	if (digits.length === 8) {
		// A UPC-E with number system 0/1 whose expansion checks out wins over
		// EAN-8: every such UPC-E with a last body digit of 5-9 also passes the
		// EAN-8 check (same weights), and real EAN-8s do not start with 0 or 1.
		const expanded = expandUpcE(digits);
		if (expanded && hasValidCheckDigit(expanded)) {
			return { kind: 'barcode', gtin: `0${expanded}`, format: 'upce', raw };
		}
		if (hasValidCheckDigit(digits)) {
			return { kind: 'barcode', gtin: digits, format: 'ean8', raw };
		}
	}
	return null;
}

/**
 * Parse scanned text (a resolved QR URL, a compact tag, or raw text from a
 * 1D barcode / manual entry) into a structured result.
 */
export function parseScannedCode(text: string): ScannedCode {
	const trimmed = text.trim();

	const legacyLocation = LEGACY_LOCATION_RE.exec(trimmed);
	if (legacyLocation) {
		return { kind: 'location', locationId: legacyLocation[1] };
	}

	const entity = ENTITY_RE.exec(trimmed);
	if (entity) {
		return { kind: 'entity', entityId: entity[1], raw: trimmed };
	}

	// `/a/{id}` is an asset ID only when the id reads as one; `/a/b` is unknown text.
	const legacyAsset = LEGACY_ASSET_RE.exec(trimmed);
	const legacyNumber = legacyAsset ? assetIdNumber(legacyAsset[1]) : 0;
	if (legacyNumber > 0) {
		return { kind: 'asset', assetId: formatAssetId(legacyNumber) };
	}

	const compactLocation = COMPACT_LOCATION_RE.exec(trimmed);
	if (compactLocation) {
		return { kind: 'location', locationId: compactLocation[1] };
	}

	const compactAsset = COMPACT_ASSET_RE.exec(trimmed);
	if (compactAsset) {
		return { kind: 'asset', assetId: formatAssetId(assetIdNumber(trimmed)) };
	}

	const dashedAsset = DASHED_ASSET_RE.exec(trimmed);
	if (dashedAsset) {
		return { kind: 'asset', assetId: formatAssetId(assetIdNumber(trimmed)) };
	}

	if (DIGITS_RE.test(trimmed)) {
		const barcode = parseBarcode(trimmed);
		if (barcode) return barcode;
	}

	return { kind: 'unknown', raw: trimmed };
}
