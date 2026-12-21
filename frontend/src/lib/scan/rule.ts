/**
 * The scan rule (spec #39, "The scan rule (outside a task)"): what a scanned code
 * opens, decided from what the lookup found. Pure: the router (`router.svelte.ts`)
 * does the lookup before and carries the decision out after.
 *
 * | Lookup                                 | Decision                                   |
 * |----------------------------------------|--------------------------------------------|
 * | Asset ID held by one item              | The item page (archived items included)    |
 * | Asset ID held by one location          | The location stand-in (Browse filtered)    |
 * | Asset ID held by none or two and more  | Search with the raw text (for now)         |
 * | Location / entity URL, found           | The item page or the location stand-in     |
 * | Location / entity URL, unknown UUID    | Warning toast, then Search with the raw text |
 * | Product barcode, one item carries it   | The item page (archived items included)    |
 * | Product barcode, otherwise             | The barcode page `/barcode/[code]`         |
 * | Anything else                          | Search with the raw text                   |
 *
 * Later tickets replace the "for now" rows: the asset ID page for two and more
 * holders, the spare asset tag page and automatic-zone warnings for none, the
 * barcode page for product barcodes.
 */

import type { BarcodeMatch } from '$lib/api/barcode';
import type { EntityHolder } from '$lib/api/entities';

/** What the router found out about a scanned code before the rule decides. */
export type ScanLookup =
	/** Every holder of the asset ID (`entities.holdersOf`). */
	| { kind: 'asset'; raw: string; assetId: string; holders: EntityHolder[] }
	/** A location URL or an entity URL; `entity` is null when Homebox has no such ID. */
	| { kind: 'entity'; raw: string; entityId: string; entity: EntityHolder | null }
	/** `matches`: every item whose Barcode field holds the code (`barcode.items`). */
	| { kind: 'barcode'; raw: string; gtin: string; matches: BarcodeMatch[] }
	| { kind: 'unknown'; raw: string };

/** Where a scan goes. A `warning` is shown as a toast before the navigation. */
export type ScanDecision =
	| { open: 'item'; itemId: string }
	/** The location stand-in: Browse filtered to the location, until the Locations spec. */
	| { open: 'location'; locationId: string; name: string }
	/** The barcode page (`/barcode/[code]`): matches, or the lookup result when none. */
	| { open: 'barcode'; code: string }
	/** Search (Browse today) with `query` in the field, so a misread is obvious. */
	| { open: 'search'; query: string; warning?: string };

function openHolder(holder: EntityHolder): ScanDecision {
	return holder.isLocation
		? { open: 'location', locationId: holder.id, name: holder.name }
		: { open: 'item', itemId: holder.id };
}

/** Apply the scan rule to a looked-up code. */
export function decideScan(lookup: ScanLookup): ScanDecision {
	switch (lookup.kind) {
		case 'asset':
			if (lookup.holders.length === 1) return openHolder(lookup.holders[0]);
			return { open: 'search', query: lookup.raw };
		case 'entity':
			if (lookup.entity) return openHolder(lookup.entity);
			return {
				open: 'search',
				query: lookup.raw,
				warning: `No item or location has the ID ${lookup.entityId}`,
			};
		case 'barcode':
			if (lookup.matches.length === 1) return { open: 'item', itemId: lookup.matches[0].id };
			return { open: 'barcode', code: lookup.gtin };
		case 'unknown':
			return { open: 'search', query: lookup.raw };
	}
}

/** Whether a decision opens what the code is (short buzz, green flash) or not (triple buzz, red). */
export function scanSucceeded(decision: ScanDecision): boolean {
	return decision.open !== 'search';
}
