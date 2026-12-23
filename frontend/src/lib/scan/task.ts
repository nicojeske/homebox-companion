/**
 * The words of a task mode (spec #39): the strip under the header while a task holds the scans,
 * and the warning for a code the task does not use.
 */

import type { ScannedCode } from '$lib/utils/scanCode';

/** Why a scan is refused while a sheet asks about the thing it would change. */
export const ANSWER_FIRST = 'Answer this first';

/** Unknown text is quoted up to this many characters. */
const QUOTE_MAX = 32;

/** What a task's scans go into: the task, or the one field it is (spec #40's asset ID edit). */
export type TaskTarget = 'task' | 'field';

/** "Moving: scans go to this task", "Editing: scans go to this field". */
export function taskStripText(label: string, target: TaskTarget = 'task'): string {
	return `${label}: scans go to this ${target}`;
}

/** What a code is, as the start of a sentence; unknown text is quoted as it was scanned. */
function whatItIs(code: ScannedCode, raw: string): string {
	switch (code.kind) {
		case 'asset':
			return `That's an asset tag (${code.assetId})`;
		case 'barcode':
			return `That's a product barcode (${code.gtin})`;
		case 'location':
			return "That's a location tag";
		case 'entity':
			return "That's an item or location label";
		case 'unknown': {
			const text = raw.length > QUOTE_MAX ? `${raw.slice(0, QUOTE_MAX - 1)}…` : raw;
			return `"${text}" is not a code this app knows`;
		}
	}
}

/** The camera's card while a code is looked up: "Looking up 000-107…". */
export function lookingUpText(code: ScannedCode): string {
	if (code.kind === 'asset') return `Looking up ${code.assetId}…`;
	if (code.kind === 'barcode') return `Looking up ${code.gtin}…`;
	return 'Looking that up…';
}

/** A code the task used without saying what for: "That's an asset tag (000-107): used while adding". */
export function usedCodeMessage(code: ScannedCode, raw: string, label: string): string {
	return `${whatItIs(code, raw)}: used while ${label.toLowerCase()}`;
}

/**
 * The warning for a code the task does not handle:
 * "That's a product barcode (0088381640187): not used while moving".
 */
export function foreignCodeMessage(code: ScannedCode, raw: string, label: string): string {
	return `${whatItIs(code, raw)}: not used while ${label.toLowerCase()}`;
}
