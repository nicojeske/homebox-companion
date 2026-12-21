import { describe, expect, it } from 'vitest';
import { lendInput, lentSinceFor, sameBorrower, visibleSuggestions } from './lendForm';

const loan = { borrower: 'Jonas', lentSince: '2026-11-12' };

describe('lentSinceFor', () => {
	it('is today for a new loan', () => {
		expect(lentSinceFor('Jonas', null, '2026-12-21')).toBe('2026-12-21');
	});
	it('keeps the loan date while the borrower is the same, apart from case and spaces', () => {
		expect(lentSinceFor(' jonas ', loan, '2026-12-21')).toBe('2026-11-12');
	});
	it('resets to today for another borrower', () => {
		expect(lentSinceFor('Ben', loan, '2026-12-21')).toBe('2026-12-21');
	});
	it('falls back to today when the loan has no date', () => {
		expect(lentSinceFor('Jonas', { borrower: 'Jonas', lentSince: '' }, '2026-12-21')).toBe(
			'2026-12-21'
		);
	});
});

describe('lendInput', () => {
	it('needs a borrower', () => {
		expect(lendInput({ borrower: '  ', lentSince: '2026-12-21', dueBack: '' })).toBeNull();
	});
	it('trims the name and leaves an empty due date out', () => {
		expect(lendInput({ borrower: ' Jonas ', lentSince: '2026-12-21', dueBack: '' })).toEqual({
			borrower: 'Jonas',
			lentSince: '2026-12-21',
			dueBack: null,
		});
	});
});

describe('suggestions', () => {
	it('compares names loosely', () => {
		expect(sameBorrower('Ben  Meyer', ' ben meyer')).toBe(true);
	});
	it('compares case the way the server does (casefold: ß is ss)', () => {
		expect(sameBorrower('Frau  Straße', ' frau STRASSE')).toBe(true);
		expect(sameBorrower('Ben', 'Bea')).toBe(false);
	});
	it('drops the exactly typed name and caps the list', () => {
		const names = ['Jonas', 'Joanna', 'Jo', 'Joe', 'Joel', 'Joey', 'Joss'];
		expect(visibleSuggestions(names, 'Jonas')).toEqual([
			'Joanna',
			'Jo',
			'Joe',
			'Joel',
			'Joey',
			'Joss',
		]);
	});
});
