/**
 * The "what it is" text of a typed code's Open row (spec #39, typed codes): "Open 001-281 · Drill".
 * Written over the same lookup and decision the scan router acts on, so the row and the
 * navigation never disagree. A decision this file does not know yet falls to the default.
 */

import { classifyEmptyAssetId, type ScanDecision, type ScanLookup } from './rule';

/** The code as the row shows it: the asset ID, or the barcode's digits. */
export function codeLabel(lookup: ScanLookup): string {
	switch (lookup.kind) {
		case 'asset':
			return lookup.assetId;
		case 'barcode':
			return lookup.gtin;
		case 'entity':
			return lookup.entityId;
		case 'unknown':
			return lookup.raw;
	}
}

function holderName(lookup: ScanLookup, itemId: string): string | null {
	switch (lookup.kind) {
		case 'asset':
			return lookup.holders.find((h) => h.id === itemId)?.name ?? null;
		case 'barcode':
			return lookup.matches.find((m) => m.id === itemId)?.name ?? null;
		case 'entity':
			return lookup.entity?.name ?? null;
		case 'unknown':
			return null;
	}
}

/** What the code opens, in a few words. */
export function describeDecision(lookup: ScanLookup, decision: ScanDecision): string {
	switch (decision.open) {
		case 'item':
			return holderName(lookup, decision.itemId) ?? 'item';
		case 'location':
			return `${decision.name} (location)`;
		case 'barcode':
			return 'product barcode';
		case 'tag':
			return lookup.kind === 'asset' && lookup.holders.length > 1
				? `${lookup.holders.length} things`
				: 'spare asset tag';
		case 'search':
			return describeSearch(lookup);
	}
	// No default: a decision added to `ScanDecision` fails type checking here until it has a label.
}

/** An asset ID the rule sends to search: nothing holds it, and why that is. */
function describeSearch(lookup: ScanLookup): string {
	if (lookup.kind !== 'asset' || lookup.holders.length > 0) return 'search';
	switch (classifyEmptyAssetId(lookup.assetId, lookup.nextTag)) {
		case 'automatic':
			return 'automatic ID, nothing has it';
		case 'unprinted':
			return 'not printed';
		default:
			return 'nothing has it';
	}
}

/** The row's text, "Open 001-281 · Drill". */
export function openRowText(lookup: ScanLookup, decision: ScanDecision): string {
	return `Open ${codeLabel(lookup)} · ${describeDecision(lookup, decision)}`;
}
