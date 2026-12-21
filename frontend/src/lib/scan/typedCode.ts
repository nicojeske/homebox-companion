/**
 * Typed codes (spec #39): a query that is exactly an asset ID or a check-digit-valid EAN/UPC
 * can be opened like a scan. `peekTypedCode` is the lookup behind the Open row; it goes through
 * the scan router's own lookup and rule, so the row says what the scan would do.
 * `openTypedCode.ts` carries the decision out.
 */

import { parseScannedCode, type ScannedCode } from '$lib/utils/scanCode';
import { lookupScan } from './lookup';
import { openRowText } from './describe';
import { decideScan, type ScanDecision, type ScanLookup } from './rule';

/** The code a query is exactly, or null. Location and entity URLs are left to the search. */
export function typedCodeOf(query: string): ScannedCode | null {
	const code = parseScannedCode(query);
	return code.kind === 'asset' || code.kind === 'barcode' ? code : null;
}

export interface TypedCodeResult {
	lookup: ScanLookup;
	decision: ScanDecision;
	text: string;
}

/** Look a typed query up and decide it; null when the query is not exactly a code. */
export async function peekTypedCode(query: string): Promise<TypedCodeResult | null> {
	const code = typedCodeOf(query);
	if (!code) return null;
	const lookup = await lookupScan(code, query.trim());
	const decision = decideScan(lookup);
	return { lookup, decision, text: openRowText(lookup, decision) };
}
