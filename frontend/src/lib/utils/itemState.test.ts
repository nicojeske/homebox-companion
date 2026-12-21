import { describe, expect, it } from 'vitest';
import { goneWords, localDate, loanWords, stampFor, shortDate } from './itemState';
import type { GoneState, ItemState, LoanState } from '$lib/types';

const loan = (over: Partial<LoanState> = {}): LoanState => ({
	lentTo: 'Jonas',
	lentSince: '2026-11-12',
	dueBack: '2026-12-24',
	overdue: false,
	dueToday: false,
	daysOverdue: 0,
	...over,
});
const lent = (over: Partial<LoanState> = {}): ItemState => ({ status: 'lent', loan: loan(over) });
const TODAY = '2026-12-19';

describe('localDate', () => {
	it('is the device-local calendar day, zero-padded', () => {
		expect(localDate(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
		expect(localDate(new Date(2026, 11, 19, 0, 1))).toBe('2026-12-19');
	});
});

describe('shortDate', () => {
	it('reads day and month, with the year only when it is not this year', () => {
		expect(shortDate('2026-11-12', TODAY)).toBe('12\u00a0Nov');
		expect(shortDate('2026-12-01', TODAY)).toBe('1\u00a0Dec');
		expect(shortDate('2027-01-10', TODAY)).toBe('10\u00a0Jan\u00a02027');
	});

	it('shows a date it cannot read as it is', () => {
		expect(shortDate('soon', TODAY)).toBe('soon');
	});
});

describe('stampFor', () => {
	it('has no stamp at home', () => {
		expect(stampFor({ status: 'home', loan: null })).toBeNull();
	});

	it('is a grey Gone stamp when gone, whatever the reason', () => {
		const gone: ItemState = { status: 'gone', loan: null, gone: { reason: null, date: null } };
		expect(stampFor(gone)).toEqual({ status: 'withdrawn', label: 'Gone' });
	});

	it('is a blue Lent stamp while the loan is not due', () => {
		expect(stampFor(lent())).toEqual({ status: 'due', label: 'Lent' });
	});

	it('reads Due today on the due day, still blue', () => {
		expect(stampFor(lent({ dueToday: true }))).toEqual({ status: 'due', label: 'Due today' });
	});

	it('is a red Overdue stamp with the days once past due', () => {
		expect(stampFor(lent({ overdue: true, daysOverdue: 18 }))).toEqual({
			status: 'overdue',
			label: 'Overdue · 18 days',
		});
		expect(stampFor(lent({ overdue: true, daysOverdue: 1 }))?.label).toBe('Overdue · 1 day');
	});
});

describe('loanWords', () => {
	it('says who has it since when and when it is due back', () => {
		expect(loanWords(loan(), TODAY)).toEqual({
			borrower: 'Jonas',
			since: ' since 12\u00a0Nov',
			due: ' ·\u00a0due back 24\u00a0Dec',
			overdue: null,
		});
	});

	it('adds the days overdue', () => {
		const words = loanWords(loan({ dueBack: '2026-12-01', overdue: true, daysOverdue: 18 }), TODAY);
		expect(words.due).toBe(' ·\u00a0due back 1\u00a0Dec');
		expect(words.overdue).toBe(' ·\u00a018 days overdue');
	});

	it('reads due today on the due day', () => {
		expect(loanWords(loan({ dueBack: TODAY, dueToday: true }), TODAY).due).toBe(
			' ·\u00a0due today'
		);
	});

	it('leaves out what the loan does not have', () => {
		expect(loanWords(loan({ lentSince: null, dueBack: null }), TODAY)).toEqual({
			borrower: 'Jonas',
			since: '',
			due: '',
			overdue: null,
		});
	});
});

const gone = (over: Partial<GoneState> = {}): GoneState => ({
	reason: 'Sold',
	date: '2026-12-19',
	buyer: null,
	price: null,
	...over,
});

describe('goneWords', () => {
	it('says who it was sold to, for how much and when', () => {
		expect(goneWords(gone({ buyer: 'Max', price: 40 }), 'EUR', 'en-GB')).toBe(
			'Sold to Max for €40, 19\u00a0Dec\u00a02026'
		);
		expect(goneWords(gone({ buyer: 'Max', price: 40.5 }), 'EUR', 'de-DE')).toBe(
			'Sold to Max for 40,50\u00a0€, 19\u00a0Dec\u00a02026'
		);
	});

	it('leaves out the buyer or price it does not have, and the currency when unknown', () => {
		expect(goneWords(gone({ price: 12 }), null, 'en-GB')).toBe(
			'Sold for 12, 19\u00a0Dec\u00a02026'
		);
		expect(goneWords(gone({ buyer: 'Max' }), 'EUR', 'en-GB')).toBe(
			'Sold to Max, 19\u00a0Dec\u00a02026'
		);
		expect(goneWords(gone(), 'EUR', 'en-GB')).toBe('Sold, 19\u00a0Dec\u00a02026');
		expect(goneWords(gone({ price: 0 }), 'EUR', 'en-GB')).toBe(
			'Sold for €0, 19\u00a0Dec\u00a02026'
		);
	});

	it('names the other reasons with the date', () => {
		expect(goneWords(gone({ reason: 'Given away' }))).toBe('Given away, 19\u00a0Dec\u00a02026');
		expect(goneWords(gone({ reason: 'Thrown away', date: null }))).toBe('Thrown away');
		expect(goneWords(gone({ reason: 'Lost' }))).toBe('Lost, 19\u00a0Dec\u00a02026');
	});

	it('reads reason not recorded for an item archived in Homebox', () => {
		expect(goneWords(gone({ reason: null, date: null }))).toBe('Gone · reason not recorded');
	});
});
