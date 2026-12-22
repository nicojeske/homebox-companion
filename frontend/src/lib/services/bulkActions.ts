/**
 * The bulk actions as data (spec #44): what the bulk runner runs on each item and what the confirm
 * sheet says before it does. A spec is plain JSON so the undo store keeps it with the batch and a
 * result sheet that comes back after a reload can still Retry failed.
 *
 * To plug in a new action: add a variant to `BulkActionSpec`, one case in `performerFor` (what one
 * item's write is, returning a `WriteOutcome`) and one in `confirmFor` (the confirm sheet's words).
 */
import { items, type GoneInput, type ItemProblem } from '$lib/api/items';
import type { ItemState } from '$lib/types';
import { errorMessage } from '$lib/utils/errorMessage';
import { sameBorrower } from '$lib/utils/lendForm';
import { fileUnder, lendInput, type Destination, type WriteOutcome } from './destinationWriter';
import { changeTagOnItem, type TagOp, type TagRef } from './tagWriter';

/** A selected item with what the confirm sheet can say about it before anything is written. */
export interface BulkTarget {
	id: string;
	name: string;
	photoId: string | null;
	state?: ItemState;
	/** The location it is in, when known (a Search hit's last path segment). */
	parentId?: string | null;
	/** The Tags it carries, when known (a Search hit's), for the tag actions' confirm sheet. */
	tags?: TagRef[];
	/** Its asset ID, when known (Print tags, and Delete's "asset tags become spare" line). */
	assetId?: string | null;
	/** The re-read before the run failed: what is said above may be out of date. */
	unread?: boolean;
}

/**
 * One item as it is now, read from the server: what a tick-time snapshot (a Search hit, the
 * location page's row) may no longer say after a run, a print or an edit elsewhere.
 */
export async function readTarget(id: string): Promise<Partial<BulkTarget> | null> {
	try {
		const item = await items.get(id);
		return {
			name: item.name,
			photoId: item.thumbnailId,
			state: item.state,
			parentId: item.parent?.id ?? null,
			tags: item.tags.map((t) => ({ id: t.id, name: t.name })),
			assetId: item.assetId,
		};
	} catch {
		return null;
	}
}

export type BulkActionSpec =
	| DestinationSpec
	| {
			/** Add tag / Remove tag: one Tag on or off each item through the item state service. */
			kind: 'tag';
			op: TagOp;
			tag: TagRef;
			name: string;
			past: string;
			title: string;
			verb: string;
	  }
	| {
			/**
			 * Dismiss · reason (Cleanup lists, spec #45): one dismissals call for the whole selection,
			 * one batch entry whose Undo is one call (the runner does it, not a per-item performer).
			 */
			kind: 'dismiss';
			problem: ItemProblem;
			name: string;
			past: string;
			title: string;
			verb: string;
	  }
	| {
			/** Deletes each item for good (no Undo: the batch has no snapshots). */
			kind: 'delete';
			name: string;
			past: string;
			title: string;
			verb: string;
	  };

type DestinationSpec = {
	/** Writes each item through the Destination writer (Move, Lend, Gone, Returned, Not gone after all). */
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

/** Bulk Delete's outcome: the item is gone for good, so there is no snapshot and no Undo entry. */
export type BulkOutcome = WriteOutcome | { kind: 'deleted' };

export type Performer = (itemId: string) => Promise<BulkOutcome>;

export function performerFor(spec: BulkActionSpec): Performer {
	switch (spec.kind) {
		case 'destination':
			return (id) => fileUnder(id, spec.destination);
		case 'tag':
			return (id) => changeTagOnItem(id, spec.op, spec.tag);
		case 'dismiss':
			// The runner dismisses a batch in one call; an item alone never goes through here.
			return async () => ({ kind: 'failed', reason: 'Dismiss runs as one batch' });
		case 'delete':
			return async (id) => {
				try {
					await items.delete(id);
					return { kind: 'deleted' };
				} catch (error) {
					return { kind: 'failed', reason: errorMessage(error, 'Something went wrong') };
				}
			};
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
		destination: { kind: 'lend', ...lendInput({ borrower: who, dueBack: input.dueBack }) },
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

export function addTagSpec(tag: TagRef): BulkActionSpec {
	return {
		kind: 'tag',
		op: 'add',
		tag,
		name: `Add tag ${tag.name}`,
		past: `tagged ${tag.name}`,
		title: `Adding tag ${tag.name}`,
		verb: 'Add tag to',
	};
}

export function removeTagSpec(tag: TagRef): BulkActionSpec {
	return {
		kind: 'tag',
		op: 'remove',
		tag,
		name: `Remove tag ${tag.name}`,
		past: `untagged ${tag.name}`,
		title: `Removing tag ${tag.name}`,
		verb: 'Remove tag from',
	};
}

/** Every Tag on the selection with the number of items that carry it: most first, then by name. */
export function tagsOn(targets: readonly BulkTarget[]): (TagRef & { count: number })[] {
	const found = new Map<string, TagRef & { count: number }>();
	for (const target of targets) {
		for (const tag of target.tags ?? []) {
			const known = found.get(tag.id);
			if (known) known.count += 1;
			else found.set(tag.id, { id: tag.id, name: tag.name, count: 1 });
		}
	}
	return [...found.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

/** Bulk Gone from the Gone sheet, filled once for the whole selection. */
export function goneSpec(input: GoneInput): BulkActionSpec {
	return {
		kind: 'destination',
		destination: { kind: 'gone', reason: input.reason, input },
		name: 'Mark gone',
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

/** Dismiss · reason for a Cleanup list's kind ("Won't tag this"). */
export function dismissSpec(problem: ItemProblem, reason: string): BulkActionSpec {
	return {
		kind: 'dismiss',
		problem,
		name: `Dismiss · ${reason}`,
		past: 'dismissed',
		title: 'Dismissing',
		verb: 'Dismiss',
	};
}

export function deleteSpec(): BulkActionSpec {
	return {
		kind: 'delete',
		name: 'Delete',
		past: 'deleted',
		title: 'Deleting',
		verb: 'Delete',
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

/** The sentences the confirm sheet says about what a Destination does to lent and gone items. */
const loansEnd = (n: number) =>
	`${n} ${plural(n, 'is', 'are')} lent out: ${plural(n, 'its loan ends', 'their loans end')}.`;
const comeBack = (n: number) =>
	`${n} ${plural(n, 'is', 'are')} gone: ${plural(n, 'it comes back', 'they come back')}.`;

/** What a move to the location does beyond moving: loans ending, comebacks, skips. */
function moveEffects(locationId: string, targets: readonly BulkTarget[]) {
	const count = (fits: (t: BulkTarget) => boolean) => targets.filter(fits).length;
	return {
		lent: count((t) => t.state?.status === 'lent'),
		gone: count((t) => t.state?.status === 'gone'),
		already: count((t) => t.state?.status === 'home' && t.parentId === locationId),
	};
}

/**
 * Whether a bulk Move needs an answer: `confirm` when a loan ends, a gone item comes back or an
 * item's state isn't known; `nothing` when all are there already; else it starts at once.
 */
export function moveGate(
	locationId: string,
	targets: readonly BulkTarget[]
): 'confirm' | 'start' | 'nothing' {
	const { lent, gone, already } = moveEffects(locationId, targets);
	if (lent > 0 || gone > 0 || targets.some((t) => t.unread || !t.state)) return 'confirm';
	return already === targets.length ? 'nothing' : 'start';
}

/** The toast's words when a move had nothing to write. */
export function alreadyIn(count: number, location: string): string {
	return count === 1 ? `Already in ${location}` : `${count} already in ${location}`;
}

export function confirmFor(spec: BulkActionSpec, targets: readonly BulkTarget[]): Confirmation {
	const n = targets.length;
	const count = `${n} ${plural(n, 'item', 'items')}`;
	switch (spec.kind) {
		case 'delete':
			return { title: spec.name, headline: count, lines: [], button: `${spec.verb} ${n}` };
		case 'dismiss':
			return {
				title: spec.name,
				headline: count,
				lines: ['They leave the list. Show dismissed on Cleanup brings them back.'],
				button: `${spec.verb} ${n}`,
			};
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
				if (lent > 0) lines.push(loansEnd(lent));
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
				if (gone > 0) lines.push(comeBack(gone));
				return counted(
					n - same,
					`lent to ${d.borrower.trim()}`,
					`already lent to ${d.borrower.trim()}`
				);
			}
			if (d.kind === 'location') {
				const { already } = moveEffects(d.id, targets);
				if (lent > 0) lines.push(loansEnd(lent));
				if (gone > 0) lines.push(comeBack(gone));
				if (already > 0)
					lines.push(`${already} ${plural(already, 'is', 'are')} already there and skipped.`);
				return {
					title: spec.name,
					headline: `${count} → ${d.name}`,
					lines,
					button: `${spec.verb} ${n}`,
				};
			}
			return { title: spec.name, headline: count, lines, button: `${spec.verb} ${n}` };
		}
		case 'tag': {
			const carriers = targets.filter((x) => x.tags?.some((tag) => tag.id === spec.tag.id)).length;
			const skipped = spec.op === 'add' ? carriers : n - carriers;
			const lines: string[] = [];
			if (skipped > 0) {
				lines.push(
					spec.op === 'add'
						? `${skipped} already ${plural(skipped, 'has', 'have')} it and ${plural(skipped, 'is', 'are')} skipped.`
						: `${skipped} ${plural(skipped, 'does', 'do')} not have it and ${plural(skipped, 'is', 'are')} skipped.`
				);
			}
			return {
				title: spec.name,
				headline: `${count} · ${spec.tag.name}`,
				lines,
				button: `${spec.verb} ${n}`,
			};
		}
	}
}
