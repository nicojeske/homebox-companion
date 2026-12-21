import { describe, expect, it } from 'vitest';
import type { BarcodeLookup } from '$lib/api/barcode';
import {
	canLookUpAgain,
	lookupLine,
	lookupLineParts,
	matchCountLine,
	similarNamesQuery,
} from './barcodeResult';

function lookup(overrides: Partial<BarcodeLookup>): BarcodeLookup {
	return {
		code: '0088381640187',
		status: 'hit',
		product: { title: 'Gel Pen 0.7', brand: 'Pilot', image_url: null, category: null },
		cached: false,
		looked_up_at: '2026-01-01T00:00:00Z',
		...overrides,
	};
}

describe('lookupLine', () => {
	it('names the title and brand of a hit', () => {
		expect(lookupLine(lookup({}))).toBe('Not on any item. Lookup found Gel Pen 0.7 (Pilot)');
	});

	it('leaves the brackets out without a brand', () => {
		const product = { title: 'Gel Pen 0.7', brand: null, image_url: null, category: null };
		expect(lookupLine(lookup({ product }))).toBe('Not on any item. Lookup found Gel Pen 0.7');
	});

	it('says found nothing for a miss', () => {
		expect(lookupLine(lookup({ status: 'miss', product: null }))).toBe(
			'Not on any item. Lookup found nothing'
		);
	});

	it('says the limit is reached', () => {
		expect(lookupLine(lookup({ status: 'limit_reached', product: null }))).toBe(
			'Lookup limit reached for today'
		);
	});
});

describe('lookupLineParts', () => {
	it('sets the title and brand of a hit in italics', () => {
		expect(lookupLineParts(lookup({}))).toEqual([
			{ text: 'Not on any item. Lookup found ' },
			{ text: 'Gel Pen 0.7', em: true },
			{ text: ' (' },
			{ text: 'Pilot', em: true },
			{ text: ')' },
		]);
	});

	it('is the plain line otherwise', () => {
		expect(lookupLineParts(lookup({ status: 'miss', product: null }))).toEqual([
			{ text: 'Not on any item. Lookup found nothing' },
		]);
	});
});

describe('similarNamesQuery', () => {
	it('is the looked-up title and brand for a hit only', () => {
		expect(similarNamesQuery(lookup({}))).toEqual({ title: 'Gel Pen 0.7', brand: 'Pilot' });
		expect(similarNamesQuery(lookup({ status: 'miss', product: null }))).toBeNull();
		expect(similarNamesQuery(lookup({ status: 'limit_reached', product: null }))).toBeNull();
		expect(similarNamesQuery(null)).toBeNull();
	});
});

describe('canLookUpAgain', () => {
	it('is offered on a cached hit or miss only', () => {
		expect(canLookUpAgain(lookup({ cached: true }))).toBe(true);
		expect(canLookUpAgain(lookup({ cached: true, status: 'miss', product: null }))).toBe(true);
		expect(canLookUpAgain(lookup({ cached: false }))).toBe(false);
		expect(canLookUpAgain(lookup({ cached: true, status: 'limit_reached', product: null }))).toBe(
			false
		);
	});
});

describe('matchCountLine', () => {
	it('counts the items', () => {
		expect(matchCountLine(3)).toBe('3 items carry this product barcode');
	});
});
