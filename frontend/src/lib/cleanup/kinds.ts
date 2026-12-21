/**
 * Cleanup's kinds as data (spec #45): one place for the labels, the group each belongs to, the
 * words of its Dismissal and the server's name for it, shared by Home, the lists, the fix pane and
 * the bars. A later ticket that builds a desk kind sets `built: true` and its list; nothing else
 * here changes.
 */
import type { GroupKind } from '$lib/api/cleanup';
import type { ItemProblem } from '$lib/api/items';

export type CleanupKindId =
	| 'notTagged'
	| 'noPhoto'
	| 'catchAll'
	| 'duplicates'
	| 'shared'
	| 'vague'
	| 'tags'
	| 'locations';

export interface CleanupKind {
	id: CleanupKindId;
	/** Walk kinds are fixed room by room; desk kinds at the desk. */
	group: 'walk' | 'desk';
	label: string;
	/** One line under the label on Home. */
	blurb: string;
	/** The Dismissal's words ("Won't tag this"). */
	dismissLabel: string;
	/** The server's item problem for this kind; desk kinds that are not item problems have none. */
	problem?: ItemProblem;
	/** The server's name of a desk kind that is a list of groups (`GET /cleanup/groups?kind=`). */
	groups?: GroupKind;
	/** The server's dismissal kinds of a desk kind of groups (what "Show dismissed" files under it). */
	dismissals?: readonly string[];
	/** Whether the kind's list is built; a kind not built shows a check until its ticket lands. */
	built: boolean;
}

export const CLEANUP_KINDS: readonly CleanupKind[] = [
	{
		id: 'notTagged',
		group: 'walk',
		label: 'Not tagged',
		blurb: 'Items without an asset tag',
		dismissLabel: "Won't tag this",
		problem: 'not_tagged',
		built: true,
	},
	{
		id: 'noPhoto',
		group: 'walk',
		label: 'No photo',
		blurb: 'Items nobody has photographed',
		dismissLabel: 'No photo on purpose',
		problem: 'no_photo',
		built: true,
	},
	{
		id: 'catchAll',
		group: 'walk',
		label: 'In a catch-all',
		blurb: 'Items left in a catch-all location',
		dismissLabel: 'Fine where it is',
		problem: 'catch_all',
		built: true,
	},
	{
		id: 'duplicates',
		group: 'desk',
		label: 'Likely duplicates',
		blurb: 'Items that look like the same thing',
		dismissLabel: 'Not duplicates',
		groups: 'duplicate',
		dismissals: ['duplicate'],
		built: true,
	},
	{
		id: 'shared',
		group: 'desk',
		label: 'Shared asset ID',
		blurb: 'One tag number on several things',
		dismissLabel: 'Leave it',
		groups: 'shared_asset_id',
		built: true,
	},
	{
		id: 'vague',
		group: 'desk',
		label: 'Vague names',
		blurb: 'Names that do not say what it is',
		dismissLabel: 'Name is fine',
		problem: 'vague_name',
		built: true,
	},
	{
		id: 'tags',
		group: 'desk',
		label: 'Messy tags',
		blurb: 'Tags that overlap or are not used',
		dismissLabel: 'Leave it',
		groups: 'messy_tag',
		dismissals: ['messy_tag', 'unused_tag'],
		built: true,
	},
	{
		id: 'locations',
		group: 'desk',
		label: 'Messy locations',
		blurb: 'Locations that overlap or are empty',
		dismissLabel: 'Leave it',
		groups: 'location',
		dismissals: ['messy_location', 'empty_location'],
		built: true,
	},
];

/** The key of a kind's count in `GET /cleanup` (its item problem or its group kind). */
export function countKey(kind: CleanupKind): string | undefined {
	return kind.problem ?? kind.groups;
}

export const WALK_KINDS = CLEANUP_KINDS.filter((k) => k.group === 'walk');
export const DESK_KINDS = CLEANUP_KINDS.filter((k) => k.group === 'desk');

export function kindById(id: string | undefined): CleanupKind | undefined {
	return CLEANUP_KINDS.find((k) => k.id === id);
}

/** The kind of a server item problem. */
export function kindOfProblem(problem: ItemProblem): CleanupKind {
	return CLEANUP_KINDS.find((k) => k.problem === problem || k.groups === problem) as CleanupKind;
}

/** A count in the tab, sidebar and home badge: "99+" from a hundred. */
export function capCount(n: number): string {
	return n > 99 ? '99+' : String(n);
}

/** `/cleanup`, `/cleanup/<kind>`, `/cleanup/<kind>/<subject>`, with the scope kept as `?in=`. */
export function cleanupHref(kind?: string, subject?: string, scope?: string | null): string {
	let path = '/cleanup';
	if (kind) path += `/${encodeURIComponent(kind)}`;
	if (kind && subject) path += `/${encodeURIComponent(subject)}`;
	return scope ? `${path}?in=${encodeURIComponent(scope)}` : path;
}
