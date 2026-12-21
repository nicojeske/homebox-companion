/**
 * What the barcode page (`/barcode/[code]`) says about a code, as text. Pure so the wording
 * is tested without the page.
 */

import type { BarcodeLookup } from '$lib/api/barcode';

/** "3 items carry this barcode" (two or more matches). */
export function matchCountLine(count: number): string {
	return `${count} items carry this barcode`;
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

/** The looked-up title that drives "Similar names in your inventory"; null without a hit. */
export function similarNamesQuery(lookup: BarcodeLookup | null): string | null {
	if (lookup?.status !== 'hit') return null;
	return lookup.product?.title.trim() || null;
}

/** "Look up again" is offered on a result served from the cache. */
export function canLookUpAgain(lookup: BarcodeLookup): boolean {
	return lookup.cached && (lookup.status === 'hit' || lookup.status === 'miss');
}
