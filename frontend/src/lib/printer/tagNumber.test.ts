import { describe, expect, it } from 'vitest';
import { compactForm, printedLines, SAMPLE_TAG } from './tagNumber';

describe('tag numbers', () => {
	it('encodes the compact form with no leading zeros', () => {
		expect(compactForm(1281)).toBe('a1281');
		expect(compactForm(SAMPLE_TAG)).toBe('a0');
		expect(compactForm(998_999)).toBe('a998999');
	});

	it('splits the printed number into its two lines', () => {
		expect(printedLines(1281)).toEqual(['001', '281']);
		expect(printedLines(0)).toEqual(['000', '000']);
		expect(printedLines(10_000)).toEqual(['010', '000']);
	});

	it('rejects anything but a tag number or the sample', () => {
		expect(() => compactForm(-1)).toThrow(RangeError);
		expect(() => compactForm(999_000)).toThrow(RangeError);
		expect(() => compactForm(1_000_000)).toThrow(RangeError);
		expect(() => printedLines(1.5)).toThrow(RangeError);
	});
});
