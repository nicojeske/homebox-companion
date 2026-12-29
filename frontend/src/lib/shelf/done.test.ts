import { describe, expect, it } from 'vitest';
import { doneWords, locationName } from './done';

const done = (n: number, tagged: number, path = 'Garage › Shelf 2') => ({
	added: Array.from({ length: n }, (_, i) => ({ id: `${i}`, name: `x${i}`, tagged: i < tagged })),
	location: { id: 'l', path },
	tagged,
});

describe('Done words', () => {
	it('counts items, names the path and the tagged ones', () => {
		expect(doneWords(done(12, 9)).heading).toBe('Added 12 items to Garage › Shelf 2 · 9 tagged');
		expect(doneWords(done(1, 0)).heading).toBe('Added 1 item to Garage › Shelf 2');
	});
	it('says what was updated under the heading, and alone when nothing was added', () => {
		const some = { ...done(2, 0), updated: [{}] };
		expect(doneWords(some)).toEqual({
			heading: 'Added 2 items to Garage › Shelf 2',
			detail: 'Updated 1 you already had',
		});
		expect(doneWords({ ...done(0, 0), updated: [{}, {}] })).toEqual({
			heading: 'Updated 2 you already had',
			detail: null,
		});
	});
	it('names the location by its last segment', () => {
		expect(locationName('Garage › Shelf 2')).toBe('Shelf 2');
		expect(locationName('')).toBe('the location');
	});
});
