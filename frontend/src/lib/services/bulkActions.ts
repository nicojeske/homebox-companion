/**
 * The bulk actions as data (spec #44): what the bulk runner runs on each item and what the confirm
 * sheet says before it does. A spec is plain JSON so the undo store keeps it with the batch and a
 * result sheet that comes back after a reload can still Retry failed.
 *
 * To plug in a new action: add a variant to `BulkActionSpec`, one case in `performerFor` (what one
 * item's write is, returning a `WriteOutcome`) and one in `confirmFor` (the confirm sheet's words).
 */
import type { GoneReason, ItemState } from '$lib/types';
import { sameBorrower } from '$lib/utils/lendForm';
import {
	fileUnder,
	type Destination,
	type GoneDetails,
	type WriteOutcome,
} from './destinationWriter';

/** A selected item with what the confirm sheet can say about it before anything is written. */
export interface BulkTarget {
	id: string;
	name: string;
	photoId: string | null;
	state?: ItemState;
	/** The location it is in, when known (a Search hit's last path segment). */
	parentId?: string | null;
}

export type BulkActionSpec = {
	/** Writes each item through the Destination writer (Move; later Lend, Gone, Returned, Not gone after all). */
	kind: 'destination';
	destination: Destination;
	/** The batch's name for the undo store: "Move to Garage". */
	name: string;
	/** After the count in the toast: "12 moved to Garage". */
	past: string;
	/** The result sheet's title while running and after: "Moving to Garage". */
	title: string;
	/** The confirm button once the count is known: "Move". */
	verb: string;
};

export type Performer = (itemId: string) => Promise<WriteOutcome>;

export function performerFor(spec: BulkActionSpec): Performer {
	switch (spec.kind) {
		case 'destination':
			return (id) => fileUnder(id, spec.destination);
	}
}

export function moveSpec(location: { id: string; name: string }): BulkActionSpec {
	return {
		kind: 'destination',
		destination: { kind: 'location', id: location.id, name: location.name },
		name: `Move to ${location.name}`,
		past: `moved to ${location.name}`,
		title: `Moving to ${location.name}`,
		verb: 'Move',
	};
}

export function lendSpec(input: { borrower: string; dueBack?: string | null }): BulkActionSpec {
	const who = input.borrower.trim();
	return {
		kind: 'destination',
		destination: input.dueBack
			? { kind: 'lend', borrower: who, dueBack: input.dueBack }
			: { kind: 'lend', borrower: who },
		name: `Lend to ${who}`,
		past: `lent to ${who}`,
		title: `Lending to ${who}`,
		verb: 'Lend',
	};
}

export function returnedSpec(): BulkActionSpec {
	return {
		kind: 'destination',
		destination: { kind: 'returned' },
		name: 'Returned',
		past: 'returned',
		title: 'Returning',
		verb: 'Return',
	};
}

export function goneSpec(input: { reason: GoneReason } & GoneDetails): BulkActionSpec {
	const { reason, ...rest } = input;
	const details = Object.fromEntries(Object.entries(rest).filter(([, v]) => v)) as GoneDetails;
	return {
		kind: 'destination',
		destination: Object.keys(details).length
			? { kind: 'gone', reason, details }
			: { kind: 'gone', reason },
		name: `Gone · ${reason}`,
		past: 'marked gone',
		title: 'Marking gone',
		verb: 'Mark gone',
	};
}

export function notGoneSpec(): BulkActionSpec {
	return {
		kind: 'destination',
		destination: { kind: 'notGone' },
		name: 'Not gone after all',
		past: 'brought back',
		title: 'Bringing back',
		verb: 'Bring back',
	};
}

export interface Confirmation {
	/** The sheet's title. */
	title: string;
	/** "12 items → Garage". */
	headline: string;
	/** Side effects and skips, one sentence each. */
	lines: string[];
	/** "Move 12". */
	button: string;
}

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

export function confirmFor(spec: BulkActionSpec, targets: readonly BulkTarget[]): Confirmation {
	const n = targets.length;
	const items = `${n} ${plural(n, 'item', 'items')}`;
	switch (spec.kind) {
		case 'destination': {
			const d = spec.destination;
			const lent = targets.filter((t) => t.state?.status === 'lent').length;
			const gone = targets.filter((t) => t.state?.status === 'gone').length;
			const lines: string[] = [];
			const unknown = (t: BulkTarget) => !t.state;
			const lentTo = (t: BulkTarget) =>
				t.state?.status === 'lent' ? (t.state.loan?.lentTo ?? '') : null;
			/** "5 returned · 3 not lent: skipped": the count that acts, then the skips. */
			const counted = (fit: number, done: string, skip: string) => ({
				title: spec.name,
				headline: `${fit} ${done}${n > fit ? ` · ${n - fit} ${skip}: skipped` : ''}`,
				lines,
				button: `${spec.verb} ${fit}`,
			});
			if (d.kind === 'returned') {
				return counted(
					targets.filter((t) => lentTo(t) !== null || unknown(t)).length,
					'returned',
					'not lent'
				);
			}
			if (d.kind === 'notGone') {
				return counted(
					targets.filter((t) => t.state?.status === 'gone' || unknown(t)).length,
					'brought back',
					'not gone'
				);
			}
			if (d.kind === 'gone') {
				if (lent > 0)
					lines.push(
						`${lent} ${plural(lent, 'is', 'are')} lent out: ${plural(lent, 'its loan ends', 'their loans end')}.`
					);
				return counted(n - gone, 'marked gone', 'already gone');
			}
			if (d.kind === 'lend') {
				const same = targets.filter((t) => {
					const who = lentTo(t);
					return who !== null && sameBorrower(who, d.borrower);
				}).length;
				const other = lent - same;
				if (other > 0)
					lines.push(
						`${other} ${plural(other, 'is', 'are')} lent to someone else: ${plural(other, 'it switches', 'they switch')}.`
					);
				if (gone > 0)
					lines.push(
						`${gone} ${plural(gone, 'is', 'are')} gone: ${plural(gone, 'it comes back', 'they come back')}.`
					);
				const c = counted(
					n - same,
					`lent to ${d.borrower.trim()}`,
					`already lent to ${d.borrower.trim()}`
				);
				return c;
			}
			if (d.kind === 'location') {
				const already = targets.filter(
					(t) => t.state?.status === 'home' && t.parentId === d.id
				).length;
				if (lent > 0)
					lines.push(
						`${lent} ${plural(lent, 'is', 'are')} lent out: ${plural(lent, 'its loan ends', 'their loans end')}.`
					);
				if (gone > 0)
					lines.push(
						`${gone} ${plural(gone, 'is', 'are')} gone: ${plural(gone, 'it comes back', 'they come back')}.`
					);
				if (already > 0)
					lines.push(`${already} ${plural(already, 'is', 'are')} already there and skipped.`);
				return {
					title: spec.name,
					headline: `${items} → ${d.name}`,
					lines,
					button: `${spec.verb} ${n}`,
				};
			}
			return { title: spec.name, headline: items, lines, button: `${spec.verb} ${n}` };
		}
	}
}
