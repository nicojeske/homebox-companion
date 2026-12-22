/**
 * The scan rule (spec #39, "The scan rule (outside a task)"): what a scanned code
 * opens, decided from what the lookup found. Pure: the router (`router.svelte.ts`)
 * does the lookup before and carries the decision out after.
 *
 * | Lookup                                 | Decision                                   |
 * |----------------------------------------|--------------------------------------------|
 * | Asset ID held by one item              | The item page (archived items included)    |
 * | Asset ID held by one location          | The location's page                        |
 * | Asset ID held by two or more           | The asset ID page, shared form (`/tag/..`) |
 * | Asset ID on nothing, tag range, printed| The spare asset tag page (`/tag/..`)       |
 * | Asset ID on nothing, 999-000 and up    | Warning toast, then Search                 |
 * | Asset ID on nothing, not yet printed   | Warning toast, then Search (not while the Next tag number is unset) |
 * | Location / entity URL, found           | The item page or the location's page      |
 * | Location / entity URL, unknown UUID    | Warning toast, then Search with the raw text |
 * | Product barcode, one item carries it   | The item page (archived items included)    |
 * | Product barcode, otherwise             | The barcode page `/barcode/[code]`         |
 * | Anything else                          | Search with the raw text                   |
 */

import { missingEntityMessage } from './entityCode';
import type { BarcodeMatch } from '$lib/api/barcode';
import type { EntityHolder } from '$lib/api/entities';
import { AUTOMATIC_ZONE_START, assetIdNumber } from '$lib/utils/assetId';

/** What the router found out about a scanned code before the rule decides. */
export type ScanLookup =
	/**
	 * Every holder of the asset ID (`entities.holdersOf`). `nextTag` is the Next tag number as a
	 * number (null while unset or unreadable); the lookup only reads it when no one holds the ID.
	 */
	| {
			kind: 'asset';
			raw: string;
			assetId: string;
			holders: EntityHolder[];
			nextTag: number | null;
	  }
	/** A location URL or an entity URL; `entity` is null when Homebox has no such ID. */
	| { kind: 'entity'; raw: string; entityId: string; entity: EntityHolder | null }
	/** `matches`: every item whose Barcode field holds the code (`barcode.items`). */
	| { kind: 'barcode'; raw: string; gtin: string; matches: BarcodeMatch[] }
	| { kind: 'unknown'; raw: string };

/** Where a scan goes. A `warning` is shown as a toast before the navigation. */
export type ScanDecision =
	| { open: 'item'; itemId: string }
	/** The location's page. */
	| { open: 'location'; locationId: string; name: string }
	/** `/tag/[assetId]`: the shared form (two or more holders) or the spare asset tag page. */
	| { open: 'tag'; assetId: string }
	/** The barcode page (`/barcode/[code]`): matches, or the lookup result when none. */
	| { open: 'barcode'; code: string }
	/** Search with `query` in the field, so a misread is obvious. */
	| { open: 'search'; query: string; warning?: string };

function openHolder(holder: EntityHolder): ScanDecision {
	return holder.isLocation
		? { open: 'location', locationId: holder.id, name: holder.name }
		: { open: 'item', itemId: holder.id };
}

/** What an asset ID that nothing holds is. */
export type EmptyAssetId =
	/** In the tag range and below the Next tag number: a printed tag waiting for an item. */
	| 'spare'
	/** 999-000 and up: Homebox's own numbering. */
	| 'automatic'
	/** In the tag range but at or above the Next tag number: no tag has been printed. */
	| 'unprinted'
	/** Not a tag number (000-000), or the Next tag number is unset so nothing can be said. */
	| 'unknown';

/** The warning for a tag number in the range that no tag was printed for. */
export function unprintedTagMessage(assetId: string): string {
	return `No tag ${assetId} has been printed`;
}

/** Classify an asset ID nobody holds against the Next tag number (null while unset). */
export function classifyEmptyAssetId(assetId: string, nextTag: number | null): EmptyAssetId {
	const n = assetIdNumber(assetId);
	if (n >= AUTOMATIC_ZONE_START) return 'automatic';
	if (n < 1) return 'unknown';
	if (nextTag === null) return 'unknown';
	return n < nextTag ? 'spare' : 'unprinted';
}

function emptyAssetDecision(lookup: Extract<ScanLookup, { kind: 'asset' }>): ScanDecision {
	switch (classifyEmptyAssetId(lookup.assetId, lookup.nextTag)) {
		case 'spare':
			return { open: 'tag', assetId: lookup.assetId };
		case 'automatic':
			return {
				open: 'search',
				query: lookup.raw,
				warning: `${lookup.assetId} is an automatic asset ID on nothing`,
			};
		case 'unprinted':
			return {
				open: 'search',
				query: lookup.raw,
				warning: unprintedTagMessage(lookup.assetId),
			};
		case 'unknown':
			return { open: 'search', query: lookup.raw };
	}
}

/** Apply the scan rule to a looked-up code. */
export function decideScan(lookup: ScanLookup): ScanDecision {
	switch (lookup.kind) {
		case 'asset':
			if (lookup.holders.length === 1) return openHolder(lookup.holders[0]);
			if (lookup.holders.length === 0) return emptyAssetDecision(lookup);
			return { open: 'tag', assetId: lookup.assetId };
		case 'entity':
			if (lookup.entity) return openHolder(lookup.entity);
			return {
				open: 'search',
				query: lookup.raw,
				warning: missingEntityMessage(lookup.entityId),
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
