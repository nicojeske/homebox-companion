/**
 * An item's state in words (spec #40, Item card and Status card): the stamp on the card and the
 * loan sentence on the status card. The server decides overdue for the device's date (every
 * request carries `X-Local-Date`, see `$lib/api/client`); this only says it.
 */
import type { ItemState, LoanState } from '$lib/types';

/** Holds a date, and "·" with the words after it, together when a sentence wraps. */
const NBSP = '\u00a0';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** The device's local calendar day as `YYYY-MM-DD`: "today" for the item state. */
export function localDate(now: Date = new Date()): string {
	const pad = (n: number) => String(n).padStart(2, '0');
	return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** "12 Nov", or "10 Jan 2027" (non-breaking) outside `today`'s year. A date it cannot read stays as it is. */
export function shortDate(iso: string, today: string = localDate()): string {
	const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
	if (!match) return iso;
	const [, year, month, day] = match;
	const words = `${Number(day)}${NBSP}${MONTHS[Number(month) - 1]}`;
	return year === today.slice(0, 4) ? words : `${words}${NBSP}${year}`;
}

const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;

/** The card's status stamp: blue Lent / Due today, red Overdue · n days; none at home. */
export function stampFor(state: ItemState): { status: 'due' | 'overdue'; label: string } | null {
	const loan = state.loan;
	if (state.status !== 'lent' || !loan) return null;
	if (loan.overdue) return { status: 'overdue', label: `Overdue · ${days(loan.daysOverdue)}` };
	return { status: 'due', label: loan.dueToday ? 'Due today' : 'Lent' };
}

/**
 * The status card's sentence in parts: "With {borrower}{since}{due}" plus `overdue` (set in red)
 * when it is late, e.g. "With Jonas since 12 Nov · due back 1 Dec · 18 days overdue".
 */
export function loanWords(
	loan: LoanState,
	today: string = localDate()
): { borrower: string; since: string; due: string; overdue: string | null } {
	let due = '';
	if (loan.dueToday) due = ` ·${NBSP}due today`;
	else if (loan.dueBack) due = ` ·${NBSP}due back ${shortDate(loan.dueBack, today)}`;
	return {
		borrower: loan.lentTo,
		since: loan.lentSince ? ` since ${shortDate(loan.lentSince, today)}` : '',
		due,
		overdue: loan.overdue ? ` ·${NBSP}${days(loan.daysOverdue)} overdue` : null,
	};
}
