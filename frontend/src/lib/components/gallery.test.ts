import { describe, expect, it } from 'vitest';
import { stepPhoto, stripOrder } from './gallery';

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

describe('stripOrder', () => {
	const photo = (id: string, primary = false) => ({
		id,
		primary,
		title: id,
		mimeType: 'image/jpeg',
	});

	it('puts the primary photo first and keeps the rest in upload order', () => {
		const order = stripOrder([photo('a'), photo('b'), photo('c', true), photo('d')]);
		expect(order.map((p) => p.id)).toEqual(['c', 'a', 'b', 'd']);
	});

	it('keeps upload order when there is no primary', () => {
		expect(stripOrder([photo('a'), photo('b')]).map((p) => p.id)).toEqual(['a', 'b']);
	});
});
