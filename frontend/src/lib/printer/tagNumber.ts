/**
 * Tag numbers as the label renderer sees them: the numeric value of an asset ID
 * (001-281 is 1281), its printed halves, and the compact form encoded in the Data Matrix.
 */

import { compactAssetId, formatAssetId } from '$lib/utils/assetId';

/** The sample tag (000-000) used for test prints. Never a real number. */
export const SAMPLE_TAG = 0;

/** Highest value that fits the printed `%03d-%03d` form. */
const MAX_TAG = 999_999;

function assertTag(value: number): void {
	if (!Number.isInteger(value) || value < 0 || value > MAX_TAG) {
		throw new RangeError(`Not a tag number: ${value}`);
	}
}

/** `1281` -> `"a1281"`; `0` -> `"a0"`. No leading zeros. */
export function compactForm(value: number): string {
	assertTag(value);
	return compactAssetId(value);
}

/** `1281` -> `["001", "281"]`: the two printed lines. */
export function printedLines(value: number): [string, string] {
	assertTag(value);
	const [high, low] = formatAssetId(value).split('-');
	return [high, low];
}

/** `"001-281"` -> `1281`; null when the text is not a `NNN-NNN` asset ID. */
export function parseTagNumber(text: string): number | null {
	const match = /^(\d{3})-(\d{3})$/.exec(text.trim());
	return match ? Number(match[1]) * 1000 + Number(match[2]) : null;
}
