import { describe, expect, it } from 'vitest';
import { doneHeading, locationName } from './done';

const done = (n: number, tagged: number, path = 'Garage › Shelf 2') => ({
	added: Array.from({ length: n }, (_, i) => ({ id: `${i}`, name: `x${i}` })),
	location: { id: 'l', path },
	tagged,
});

describe('Done words', () => {
	it('counts items, names the path and the tagged ones', () => {
		expect(doneHeading(done(12, 9))).toBe('Added 12 items to Garage › Shelf 2 · 9 tagged');
		expect(doneHeading(done(1, 0))).toBe('Added 1 item to Garage › Shelf 2');
	});
	it('names the location by its last segment', () => {
		expect(locationName('Garage › Shelf 2')).toBe('Shelf 2');
		expect(locationName('')).toBe('the location');
	});
});
