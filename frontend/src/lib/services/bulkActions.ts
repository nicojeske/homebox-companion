/**
 * The bulk actions as data (spec #44): what the bulk runner runs on each item and what the confirm
 * sheet says before it does. A spec is plain JSON so the undo store keeps it with the batch and a
 * result sheet that comes back after a reload can still Retry failed.
 *
 * To plug in a new action: add a variant to `BulkActionSpec`, one case in `performerFor` (what one
 * item's write is, returning a `WriteOutcome`) and one in `confirmFor` (the confirm sheet's words).
 */
import type { ItemState } from '$lib/types';
import { fileUnder, type Destination, type WriteOutcome } from './destinationWriter';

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
