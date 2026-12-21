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
import { items, type GoneInput, type StateUndo } from '$lib/api/items';
import { ApiError } from '$lib/api/client';
import type { GoneReason, ItemDetail, ItemState } from '$lib/types';
import { sameBorrower } from '$lib/utils/lendForm';

/** Where an item is filed. `returned` and `notGone` are the bulk Returned / Not gone after all actions. */
export type GoneDetails = Pick<GoneInput, 'date' | 'buyer' | 'recipient' | 'note'>;

export type Destination =
	/** `path`: the names above `name`, top level first, for the Move task's divider. */
	| { kind: 'location'; id: string; name: string; path?: string[] }
	| { kind: 'lend'; borrower: string; dueBack?: string | null }
	/** `details`: what the Gone sheet asked besides the reason (never a price: bulk Gone has none). */
	| { kind: 'gone'; reason: GoneReason; details?: GoneDetails }
	| { kind: 'returned' }
	| { kind: 'notGone' };

export type WriteOutcome =
	/** Written: `label` is what the log shows, `snapshot` what its Undo writes back. */
	| {
			kind: 'done';
			label: string;
			snapshot: StateUndo;
			state: ItemState;
			name: string;
			photoId: string | null;
	  }
	/** Nothing to write (already there): no service call was made. */
	| { kind: 'noop'; label: string; name: string; photoId: string | null }
	| { kind: 'failed'; reason: string };

type Plan =
	| { label: string; write: () => Promise<{ undo: StateUndo; state: ItemState }> }
	| { noop: string };

function plan(item: ItemDetail, destination: Destination): Plan {
	const { state } = item;
	const lentTo = state.status === 'lent' ? (state.loan?.lentTo ?? '') : null;
	const isGone = state.status === 'gone';

	switch (destination.kind) {
		case 'location': {
			const there = item.parent?.id === destination.id;
			if (there && state.status === 'home') return { noop: 'already here' };
			const label = isGone
				? there
					? 'back'
					: 'back and moved'
				: lentTo !== null
					? `returned from ${lentTo}${there ? '' : ' and moved'}`
					: 'moved';
			return { label, write: () => items.move(item.id, destination.id) };
		}
		case 'lend': {
			if (lentTo !== null && sameBorrower(lentTo, destination.borrower)) {
				return { noop: `already lent to ${destination.borrower.trim()}` };
			}
			const label = isGone
				? `back and lent to ${destination.borrower.trim()}`
				: lentTo !== null
					? `switched from ${lentTo}`
					: 'lent';
			const input = destination.dueBack
				? { borrower: destination.borrower, dueBack: destination.dueBack }
				: { borrower: destination.borrower };
			return { label, write: () => items.lend(item.id, input) };
		}
		case 'gone': {
			if (isGone) return { noop: 'already gone' };
			const label =
				lentTo !== null ? `loan to ${lentTo} ended` : `gone · ${destination.reason.toLowerCase()}`;
			return {
				label,
				write: () => items.gone(item.id, { reason: destination.reason, ...destination.details }),
			};
		}
		case 'returned':
			if (lentTo === null) return { noop: 'not lent' };
			return { label: `returned from ${lentTo}`, write: () => items.returned(item.id) };
		case 'notGone':
			if (!isGone) return { noop: 'not gone' };
			return { label: 'back', write: () => items.notGone(item.id) };
	}
}

/** The no-op label for a write the server refused with 409 (the item changed since it was read). */
function racedNoop(destination: Destination): string {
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

const reasonOf = (error: unknown) =>
	error instanceof Error ? error.message : 'Something went wrong';

/** File the item under the Destination and classify what happened. Never throws. */
export async function fileUnder(itemId: string, destination: Destination): Promise<WriteOutcome> {
	let item: ItemDetail;
	try {
		item = await items.get(itemId);
	} catch (error) {
		return { kind: 'failed', reason: reasonOf(error) };
	}
	const shown = { name: item.name, photoId: item.thumbnailId };
	const step = plan(item, destination);
	if ('noop' in step) return { kind: 'noop', label: step.noop, ...shown };
	try {
		const result = await step.write();
		return {
			kind: 'done',
			label: step.label,
			snapshot: result.undo,
			state: result.state,
			...shown,
		};
	} catch (error) {
		if (error instanceof ApiError && error.status === 409) {
			return { kind: 'noop', label: racedNoop(destination), ...shown };
		}
		return { kind: 'failed', reason: reasonOf(error) };
	}
}
