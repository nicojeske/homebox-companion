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

/** Names compared the way the Borrower list does: case and surrounding spaces ignored. */
export function sameBorrower(a: string, b: string): boolean {
	return (
		a.trim().replace(/\s+/g, ' ').toLowerCase() === b.trim().replace(/\s+/g, ' ').toLowerCase()
	);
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
export function visibleSuggestions(names: string[], typed: string, limit = 6): string[] {
	return names.filter((n) => n !== typed.trim()).slice(0, limit);
}
