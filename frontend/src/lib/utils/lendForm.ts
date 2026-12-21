/**
 * The Lend sheet's form rules, pure (spec #40, Lend sheet): what the sheet sends and when it
 * resets "Lent since" for a new borrower.
 */
import type { LendInput } from '$lib/api/items';

export interface LendFormValues {
	borrower: string;
	lentSince: string;
	dueBack: string;
}

/** How many past borrowers the sheet lists at once. */
const SUGGESTIONS_SHOWN = 6;

/**
 * A name as the server's Borrower list compares it (`borrower_key`: trim, one space between
 * words, Python's `casefold`). JS has no casefold: upper- then lower-casing folds the same way
 * for names ("Straße" and "STRASSE" both become "strasse").
 */
function borrowerKey(name: string): string {
	return name.trim().replace(/\s+/g, ' ').toUpperCase().toLowerCase();
}

/** Names compared the way the Borrower list does: case and spaces ignored. */
export function sameBorrower(a: string, b: string): boolean {
	return borrowerKey(a) === borrowerKey(b);
}

/**
 * "Lent since" to show: the prefilled value, but today once the borrower is someone else than
 * the loan being edited (a new loan starts today) unless the user set the date themselves.
 */
export function lentSinceFor(
	borrower: string,
	original: { borrower: string; lentSince: string } | null,
	today: string
): string {
	if (!original) return today;
	return sameBorrower(borrower, original.borrower) ? original.lentSince || today : today;
}

/** The request for the form, or `null` while it cannot be sent (no borrower). */
export function lendInput(values: LendFormValues): LendInput | null {
	const borrower = values.borrower.trim();
	if (!borrower) return null;
	return {
		borrower,
		lentSince: values.lentSince || null,
		dueBack: values.dueBack || null,
	};
}

/** Suggestions to list: the names the server found, minus the one exactly typed already. */
export function visibleSuggestions(names: string[], typed: string): string[] {
	return names.filter((n) => n !== typed.trim()).slice(0, SUGGESTIONS_SHOWN);
}
