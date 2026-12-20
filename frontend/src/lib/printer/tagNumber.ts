/**
 * Tag numbers as the label renderer sees them: the numeric value of an asset ID
 * (001-281 is 1281), its printed halves, and the compact form encoded in the Data Matrix.
 */

import { TAG_NUMBER_MAX, compactAssetId, formatAssetId } from '$lib/utils/assetId';

/** The sample tag (000-000) used for test prints. Never a real number. */
export const SAMPLE_TAG = 0;

/** Only tag numbers (000-001 to 998-999) and the sample 000-000 are ever printed. */
function assertTag(value: number): void {
	if (!Number.isInteger(value) || value < SAMPLE_TAG || value > TAG_NUMBER_MAX) {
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
