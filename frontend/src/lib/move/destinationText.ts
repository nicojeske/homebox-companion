/**
 * The Move task divider's words for a Destination (DESIGN.md, Move task): the title typed large
 * and, for Lend to and Gone, the line under it. A location has no line (the divider shows its
 * switch hint there).
 */
import type { Destination } from '$lib/services/destinationWriter';
import { sameBorrower } from '$lib/utils/lendForm';

export type MoveDestination = Extract<Destination, { kind: 'location' | 'lend' | 'gone' }>;

/** A Destination set as it is: a location is read by its id first, so only an item comes here. */
export type SetDestination =
	| Exclude<MoveDestination, { kind: 'location' }>
	| (Extract<MoveDestination, { kind: 'location' }> & { container: true });

/** The Move task takes these Destinations; Returned and Not gone after all are bulk-only. */
export function isMoveDestination(d: Destination | null | undefined): d is MoveDestination {
	return d?.kind === 'location' || d?.kind === 'lend' || d?.kind === 'gone';
}

/** An item filed under one is where the other would put it. */
export function sameDestination(a: MoveDestination, b: MoveDestination): boolean {
	if (a.kind === 'location' && b.kind === 'location') return a.id === b.id;
	if (a.kind === 'lend' && b.kind === 'lend') return sameBorrower(a.borrower, b.borrower);
	return a.kind === 'gone' && b.kind === 'gone';
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2026-12-01" as "1 Dec", read as a calendar date (no time zone). */
export function shortDate(iso: string): string {
	const [, month, day] = iso.split('-').map(Number);
	return `${day} ${MONTHS[month - 1]}`;
}

export function destinationText(d: MoveDestination): { title: string; detail: string | null } {
	switch (d.kind) {
		case 'location':
			return {
				title: [...(d.path ?? []), d.container ? `Inside ${d.name}` : d.name].join(' › '),
				detail: null,
			};
		case 'lend': {
			const due = d.dueBack ? ` · due back ${shortDate(d.dueBack)}` : '';
			return {
				title: `Lend to ${d.borrower.trim()}`,
				detail: `since today${due} · items keep their place`,
			};
		}
		case 'gone':
			return { title: `Gone · ${d.reason}`, detail: 'dated today' };
	}
}

/** What the log row shows after "→": the place, the Borrower, or "Gone". */
export function destinationShort(d: MoveDestination): string {
	switch (d.kind) {
		case 'location':
			return d.name;
		case 'lend':
			return d.borrower.trim();
		case 'gone':
			return 'Gone';
	}
}
