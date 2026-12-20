import { describe, expect, it } from 'vitest';
import { stepPhoto } from './gallery';

describe('stepPhoto', () => {
	const ids = ['a', 'b', 'c'];

	it('moves to the next and previous photo', () => {
		expect(stepPhoto(ids, 'a', 1)).toBe('b');
		expect(stepPhoto(ids, 'c', -1)).toBe('b');
	});

	it('wraps around at either end', () => {
		expect(stepPhoto(ids, 'c', 1)).toBe('a');
		expect(stepPhoto(ids, 'a', -1)).toBe('c');
	});

	it('starts at the first photo when the current one is gone, and is null with none', () => {
		expect(stepPhoto(ids, 'zzz', 1)).toBe('a');
		expect(stepPhoto([], 'a', 1)).toBeNull();
	});
});
