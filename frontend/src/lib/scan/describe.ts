/**
 * The "what it is" text of a typed code's Open row (spec #39, typed codes): "Open 001-281 · Drill".
 * Written over the same lookup and decision the scan router acts on, so the row and the
 * navigation never disagree. A decision this file does not know yet falls to the default.
 */

import type { ScanDecision, ScanLookup } from './rule';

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
		case 'search':
			return lookup.kind === 'asset' && lookup.holders.length === 0 ? 'nothing has it' : 'search';
		default:
			// A decision added after this label: say what the lookup knows.
			if (lookup.kind === 'asset') {
				return lookup.holders.length > 1 ? `${lookup.holders.length} things` : 'spare tag';
			}
			return 'open';
	}
}

/** The row's text, "Open 001-281 · Drill". */
export function openRowText(lookup: ScanLookup, decision: ScanDecision): string {
	return `Open ${codeLabel(lookup)} · ${describeDecision(lookup, decision)}`;
}
