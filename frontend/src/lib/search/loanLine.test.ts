import { describe, expect, it } from 'vitest';
import { loanLine } from './loanLine';

const TODAY = '2026-12-21';
const loan = {
	lentTo: 'Jonas',
	lentSince: '2026-11-12',
	dueBack: '2026-12-03',
	overdue: true,
	dueToday: false,
	daysOverdue: 18,
};

const NB = '\u00a0';

describe('loanLine', () => {
	it('names the borrower, the due day and the days overdue', () => {
		expect(loanLine(loan, TODAY)).toEqual({
			text: `Jonas · due${NB}3${NB}Dec · `,
			overdue: `18${NB}days${NB}overdue`,
		});
	});
	it('says due today without an overdue part', () => {
		const l = loanLine(
			{ ...loan, dueBack: TODAY, overdue: false, dueToday: true, daysOverdue: 0 },
			TODAY
		);
		expect(l).toEqual({ text: `Jonas · due${NB}today`, overdue: null });
	});
	it('falls back to since for a loan without a due day', () => {
		const l = loanLine({ ...loan, dueBack: null, overdue: false, daysOverdue: 0 }, TODAY);
		expect(l.text).toBe(`Jonas · since${NB}12${NB}Nov`);
	});
});
