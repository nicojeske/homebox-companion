/**
 * The Lent out view's third line on a row (spec #41, Results): "Jonas · due 1 Dec", with
 * "· 18 days overdue" (set in red) when it is late.
 */
import { localDate, shortDate } from '$lib/utils/itemState';
import type { LoanState } from '$lib/types';

const NBSP = ' ';

export function loanLine(
	loan: LoanState,
	today: string = localDate()
): { text: string; overdue: string | null } {
	let when = '';
	if (loan.dueToday) when = `due${NBSP}today`;
	else if (loan.dueBack) when = `due${NBSP}${shortDate(loan.dueBack, today)}`;
	else if (loan.lentSince) when = `since${NBSP}${shortDate(loan.lentSince, today)}`;
	const overdue = loan.overdue
		? `${loan.daysOverdue}${NBSP}${loan.daysOverdue === 1 ? 'day' : 'days'}${NBSP}overdue`
		: null;
	const text = `${loan.lentTo}${when ? ` · ${when}` : ''}`;
	// The overdue words follow the text after " · ", so they set apart in red.
	return { text: overdue ? `${text} · ` : text, overdue };
}
