import { describe, expect, it } from 'vitest';
import { isAutoCallNumber } from './callNumber';

describe('isAutoCallNumber', () => {
	it('marks auto-assigned 999- call numbers', () => {
		expect(isAutoCallNumber('999-012')).toBe(true);
	});

	it.each(['001-044', '099-999', '9990-01', ''])('leaves %j as a hand-given number', (n) => {
		expect(isAutoCallNumber(n)).toBe(false);
	});
});
