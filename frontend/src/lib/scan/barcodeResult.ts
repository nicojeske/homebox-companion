/**
 * What the barcode page (`/barcode/[code]`) says about a code, as text. Pure so the wording
 * is tested without the page.
 */

import type { BarcodeLookup } from '$lib/api/barcode';
import type { ScanResult } from './camera/cameraResult.svelte';

/** "3 items carry this product barcode" (two or more matches). */
export function matchCountLine(count: number): string {
	return `${count} items carry this product barcode`;
}

/**
 * The lookup line shown when no item carries the code. A hit names the product, with its
 * brand in brackets when UPCitemdb has one.
 */
export function lookupLine(lookup: BarcodeLookup): string {
	switch (lookup.status) {
		case 'hit': {
			const product = lookup.product;
			if (!product) return 'Not on any item. Lookup found nothing';
			const brand = product.brand ? ` (${product.brand})` : '';
			return `Not on any item. Lookup found ${product.title}${brand}`;
		}
		case 'miss':
			return 'Not on any item. Lookup found nothing';
		case 'limit_reached':
			return 'Lookup limit reached for today';
		case 'error':
			return 'Not on any item. Lookup is not available right now';
	}
}

/** What a lookup without a product says beside the barcode it was for. */
export function noProductLine(lookup: BarcodeLookup): string {
	switch (lookup.status) {
		case 'limit_reached':
			return 'Lookup limit reached for today';
		case 'error':
			return 'Lookup is not available right now';
		default:
			return 'Lookup found nothing';
	}
}

/** The camera's card once a scanned barcode was looked up. The barcode is set either way. */
export function lookupResult(lookup: BarcodeLookup): ScanResult {
	return lookup.status === 'hit' && lookup.product
		? { tone: 'ok', text: `${lookup.product.title} found` }
		: { tone: 'info', text: `${noProductLine(lookup)}. Barcode ${lookup.code} is set` };
}

/** The camera's card when an item that is already in Homebox has the scanned barcode. */
export function ownedResult(name: string): ScanResult {
	return { tone: 'info', text: `You may already have this: ${name}` };
}

/** The camera's card when the lookup of a scanned barcode was dropped (an Undo). */
export function droppedLookup(gtin: string): ScanResult {
	return { tone: 'info', text: `Barcode ${gtin} was taken off again` };
}

/**
 * The looked-up title and brand that drive "Similar names in your inventory" and the put-on
 * ranking (see `similarNames.ts`); null without a hit.
 */
export function similarNamesQuery(
	lookup: BarcodeLookup | null
): { title: string; brand: string | null } | null {
	if (lookup?.status !== 'hit') return null;
	const title = lookup.product?.title.trim();
	return title ? { title, brand: lookup.product?.brand ?? null } : null;
}

/** A piece of the lookup line; `em` pieces (the product's title and brand) are set in italics. */
export interface LinePart {
	text: string;
	em?: boolean;
}

/** `lookupLine` in pieces, so the page sets the title and brand in italics (as the spec shows). */
export function lookupLineParts(lookup: BarcodeLookup): LinePart[] {
	const product = lookup.status === 'hit' ? lookup.product : null;
	if (!product) return [{ text: lookupLine(lookup) }];
	const parts: LinePart[] = [
		{ text: 'Not on any item. Lookup found ' },
		{ text: product.title, em: true },
	];
	if (product.brand) parts.push({ text: ' (' }, { text: product.brand, em: true }, { text: ')' });
	return parts;
}

/** "Look up again" is offered on a result served from the cache. */
export function canLookUpAgain(lookup: BarcodeLookup): boolean {
	return lookup.cached && (lookup.status === 'hit' || lookup.status === 'miss');
}
