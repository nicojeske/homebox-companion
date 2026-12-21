import { describe, expect, it } from 'vitest';
import { goneInput, parsePrice, type GoneFormValues } from './goneForm';

const form = (over: Partial<GoneFormValues> = {}): GoneFormValues => ({
	reason: 'Sold',
	date: '2026-12-19',
	buyer: '',
	price: '',
	recipient: '',
	note: '',
	...over,
});

describe('parsePrice', () => {
	it('reads a price with a point or a comma', () => {
		expect(parsePrice('40')).toBe(40);
		expect(parsePrice(' 40,50 ')).toBe(40.5);
		expect(parsePrice('40.5')).toBe(40.5);
	});

	it('is null when empty and NaN when it is not a price', () => {
		expect(parsePrice('  ')).toBeNull();
		expect(parsePrice('forty')).toBeNaN();
		expect(parsePrice('-3')).toBeNaN();
	});
});

describe('goneInput', () => {
	it('needs a reason', () => {
		expect(goneInput(form({ reason: null }))).toBeNull();
	});

	it('sends Sold with its buyer, price and note, trimmed', () => {
		expect(
			goneInput(form({ buyer: ' Max ', price: '40', note: ' eBay ', recipient: 'Lisa' }))
		).toEqual({
			reason: 'Sold',
			date: '2026-12-19',
			buyer: 'Max',
			price: 40,
			note: 'eBay',
		});
	});

	it('sends Given away with its recipient only, not what was typed for Sold', () => {
		expect(
			goneInput(form({ reason: 'Given away', buyer: 'Max', price: '40', recipient: 'Lisa' }))
		).toEqual({
			reason: 'Given away',
			date: '2026-12-19',
			recipient: 'Lisa',
		});
	});

	it('leaves out empty optional fields and an empty date (today on the server)', () => {
		expect(goneInput(form({ reason: 'Lost', date: '' }))).toEqual({ reason: 'Lost' });
	});

	it('cannot be sent with a price that is not one', () => {
		expect(goneInput(form({ price: 'forty' }))).toBeNull();
	});
});
