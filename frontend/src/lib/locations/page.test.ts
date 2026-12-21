import { describe, expect, it } from 'vitest';
import { countsLine, tagLabel } from './page';

describe('countsLine', () => {
	it('types the counts and leaves zero ones out', () => {
		expect(countsLine({ items: 38, lent: 2, gone: 1 })).toBe('38 items · 2 lent out · 1 gone');
		expect(countsLine({ items: 1, lent: 0, gone: 0 })).toBe('1 item');
		expect(countsLine({ items: 0, lent: 0, gone: 3 })).toBe('3 gone');
		expect(countsLine({ items: 0, lent: 0, gone: 0 })).toBe('empty');
	});
});

describe('tagLabel', () => {
	it('shows a tag number and calls the rest no tag', () => {
		expect(tagLabel('000-007')).toBe('000-007');
		expect(tagLabel(null)).toBe('no tag');
		expect(tagLabel('999-001')).toBe('no tag');
	});
});
