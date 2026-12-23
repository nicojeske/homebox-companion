/**
 * An item's state in words (spec #40, Item card and Status card): the stamp on the card and the
 * loan or gone sentence on the status card. The server decides overdue for the device's date (every
 * request carries `X-Local-Date`, see `$lib/api/client`); this only says it.
 */
import type { GoneState, ItemState, LoanState } from '$lib/types';

/** The state of a list entry: what the server read, else gone for an archived one and home. */
export function stateOf(entry: { archived: boolean; state?: ItemState | null }): ItemState {
	return entry.state ?? { status: entry.archived ? 'gone' : 'home', loan: null };
}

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

/** "19 Dec 2026" (non-breaking), always with the year: when something went is a record. */
export function fullDate(iso: string): string {
	return shortDate(iso, '');
}

const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;

/** The card's status stamp: grey Gone, blue Lent / Due today, red Overdue · n days; none at home. */
export function stampFor(
	state: ItemState
): { status: 'due' | 'overdue' | 'withdrawn'; label: string } | null {
	if (state.status === 'gone') return { status: 'withdrawn', label: 'Gone' };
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

/** A price in the collection's currency when known ("€40", "40,50 €"), else the plain number. */
export function formatPrice(
	price: number,
	currency: string | null,
	locale: string | undefined
): string {
	const digits = Number.isInteger(price) ? 0 : 2;
	const options: Intl.NumberFormatOptions = {
		minimumFractionDigits: digits,
		maximumFractionDigits: 2,
	};
	try {
		if (currency)
			return new Intl.NumberFormat(locale, { ...options, style: 'currency', currency }).format(
				price
			);
	} catch {
		// An unknown currency code: the plain number below.
	}
	return new Intl.NumberFormat(locale, options).format(price);
}

/**
 * The status card's sentence for a gone item: "Sold to Max for €40, 19 Dec 2026", "Given away,
 * 19 Dec 2026", or "Gone · reason not recorded" for an item archived in Homebox's UI.
 */
export function goneWords(
	gone: GoneState,
	currency: string | null = null,
	locale: string | undefined = undefined
): string {
	if (!gone.reason) return 'Gone · reason not recorded';
	let words: string = gone.reason;
	if (gone.reason === 'Sold') {
		if (gone.buyer) words += ` to ${gone.buyer}`;
		if (gone.price != null) words += ` for ${formatPrice(gone.price, currency, locale)}`;
	}
	return gone.date ? `${words}, ${fullDate(gone.date)}` : words;
}
