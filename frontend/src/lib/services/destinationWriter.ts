/**
 * The Destination writer (spec #44): files one item under a Destination by calling the item state
 * service, so a move or a bulk action writes exactly what the item page writes. Destination wins:
 * moving a lent item ends the loan, moving a gone item brings it back, lending to Ben switches
 * from Anna or brings a gone item back, Gone ends a loan first; no prompts (the service does it).
 *
 * The service cannot say "no-op" for every case (lending to the same Borrower just rewrites the
 * loan), so the item is read first and a change that would write nothing makes no service call.
 * Never toasts: callers decide what to show, and refresh once per batch (`refreshAfterItemWrite`).
 */
import { items, type GoneInput } from '$lib/api/items';
import type { GoneReason, ItemDetail } from '$lib/types';
import { sameBorrower } from '$lib/utils/lendForm';
import { readThenWrite, type Plan, type WriteOutcome } from './readThenWrite';

export type { WriteOutcome };

/** Where an item is filed. `returned` and `notGone` are the bulk Returned / Not gone after all actions. */
export type Destination =
	/**
	 * `path`: the names above `name`, top level first, for the Move task's divider. `container`: an
	 * item things go inside, not a location (the move is the same; the Move task only).
	 */
	| { kind: 'location'; id: string; name: string; path?: string[]; container?: boolean }
	| { kind: 'lend'; borrower: string; dueBack?: string | null }
	/** `input`: the whole Gone sheet (date, buyer, recipient, note), filled once for a bulk Gone. */
	| { kind: 'gone'; reason: GoneReason; input?: GoneInput }
	| { kind: 'returned' }
	| { kind: 'notGone' };

/** The label of a row that wrote nothing: what the item already is. */
function noopLabel(destination: Destination): string {
	switch (destination.kind) {
		case 'location':
			return 'already here';
		case 'lend':
			return `already lent to ${destination.borrower.trim()}`;
		case 'gone':
			return 'already gone';
		case 'returned':
			return 'not lent';
		case 'notGone':
			return 'not gone';
	}
}

function plan(item: ItemDetail, destination: Destination): Plan {
	const { state } = item;
	const lentTo = state.status === 'lent' ? (state.loan?.lentTo ?? '') : null;
	const isGone = state.status === 'gone';
	const noop = { noop: noopLabel(destination) };

	switch (destination.kind) {
		case 'location': {
			const there = item.parent?.id === destination.id;
			if (there && state.status === 'home') return noop;
			const label = isGone
				? there
					? 'back'
					: 'back and moved'
				: lentTo !== null
					? `returned from ${lentTo}${there ? '' : ' and moved'}`
					: 'moved';
			return {
				label,
				highlight: isGone || lentTo !== null,
				origin: there ? undefined : item.parent?.name,
				write: () => items.move(item.id, destination.id),
			};
		}
		case 'lend': {
			if (lentTo !== null && sameBorrower(lentTo, destination.borrower)) return noop;
			const who = destination.borrower.trim();
			const label = isGone
				? `back and lent to ${who}`
				: lentTo !== null
					? `switched from ${lentTo}`
					: 'lent';
			return {
				label,
				highlight: isGone || lentTo !== null,
				write: () => items.lend(item.id, lendInput(destination)),
			};
		}
		case 'gone': {
			if (isGone) return noop;
			return {
				// A lent item's loan ends; otherwise the row already says "Gone", so only the reason.
				label: lentTo !== null ? `loan to ${lentTo} ended` : destination.reason.toLowerCase(),
				highlight: lentTo !== null,
				write: () => items.gone(item.id, destination.input ?? { reason: destination.reason }),
			};
		}
		case 'returned':
			if (lentTo === null) return noop;
			return {
				label: `returned from ${lentTo}`,
				highlight: true,
				write: () => items.returned(item.id),
			};
		case 'notGone':
			if (!isGone) return noop;
			return { label: 'back', highlight: true, write: () => items.notGone(item.id) };
	}
}

/** The input of a lend: the due date only when there is one. */
export function lendInput(destination: { borrower: string; dueBack?: string | null }): {
	borrower: string;
	dueBack?: string;
} {
	return destination.dueBack
		? { borrower: destination.borrower, dueBack: destination.dueBack }
		: { borrower: destination.borrower };
}

/** File the item under the Destination and classify what happened. Never throws. */
export function fileUnder(itemId: string, destination: Destination): Promise<WriteOutcome> {
	return readThenWrite(itemId, (item) => plan(item, destination), noopLabel(destination));
}
