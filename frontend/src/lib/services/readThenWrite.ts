/**
 * One item's change for the Move task and the bulk runner (spec #44): read the item, skip it when
 * it already is as asked (no service call), else write through the item state service, which
 * answers with the snapshot Undo writes back. The Destination writer and the tag writer differ
 * only in how they decide (`decide`); the reading, the no-op rule, the 409 and the failure reason
 * are this one skeleton. Never throws.
 */
import { items, type StateUndo } from '$lib/api/items';
import { ApiError } from '$lib/api/client';
import type { ItemDetail, ItemState } from '$lib/types';
import { errorMessage, isOffline } from '$lib/utils/errorMessage';

export type WriteOutcome =
	/**
	 * Written: `label` is what the log shows, `snapshot` what its Undo writes back; `highlight`
	 * marks a change that ends or switches a loan or brings an item back (brass in the log).
	 */
	| {
			kind: 'done';
			label: string;
			highlight: boolean;
			snapshot: StateUndo;
			state: ItemState;
			name: string;
			photoId: string | null;
			/** The place the item was moved out of; absent when it kept its place (or had none). */
			origin?: string;
			/** How many things went along inside the moved item. */
			inside?: number;
	  }
	/** Nothing to write (already there): no service call was made. */
	| { kind: 'noop'; label: string; name: string; photoId: string | null }
	/**
	 * `offline`: it failed for want of a connection. `final`: the server refused it for good (422),
	 * so trying again cannot work.
	 */
	| { kind: 'failed'; reason: string; offline?: boolean; final?: boolean };

/** What to do with one item: write it, or leave it (`noop`, the label to show). */
export type Plan =
	| {
			label: string;
			highlight?: boolean;
			/** For a move: the name of the place the item leaves. */
			origin?: string;
			write: () => Promise<{ undo: StateUndo; state: ItemState; inside?: number }>;
	  }
	| { noop: string };

function failed(error: unknown): WriteOutcome {
	const reason = errorMessage(error, 'Something went wrong');
	if (error instanceof ApiError && error.status === 422) {
		return { kind: 'failed', reason, final: true };
	}
	return isOffline(error) ? { kind: 'failed', reason, offline: true } : { kind: 'failed', reason };
}

/**
 * `racedNoop`: the label when the server refuses with 409 (the item changed since it was read,
 * which means there is nothing left to do).
 */
export async function readThenWrite(
	itemId: string,
	decide: (item: ItemDetail) => Plan,
	racedNoop: string
): Promise<WriteOutcome> {
	let item: ItemDetail;
	try {
		item = await items.get(itemId);
	} catch (error) {
		return failed(error);
	}
	const shown = { name: item.name, photoId: item.thumbnailId };
	const step = decide(item);
	if ('noop' in step) return { kind: 'noop', label: step.noop, ...shown };
	try {
		const result = await step.write();
		return {
			kind: 'done',
			label: step.label,
			highlight: step.highlight ?? false,
			snapshot: result.undo,
			state: result.state,
			origin: step.origin,
			inside: result.inside,
			...shown,
		};
	} catch (error) {
		if (error instanceof ApiError && error.status === 409) {
			return { kind: 'noop', label: racedNoop, ...shown };
		}
		return failed(error);
	}
}
