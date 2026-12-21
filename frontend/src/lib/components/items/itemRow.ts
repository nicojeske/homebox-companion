/**
 * The shared item row's words (spec #41, Rows): the mini stamp an item away from home carries, and
 * the match line naming the field a search matched outside the name and path. Used by Search,
 * Home's Recently added, the item pickers, a barcode's items and an asset ID's holders.
 */
import type { ItemPathSegment, ItemState, SearchHit, SnippetPart } from '$lib/types';

/** What a row shows of an item: a search hit carries all of it, other lists the first part. */
export type RowItem = Pick<
	SearchHit,
	'id' | 'name' | 'assetId' | 'quantity' | 'thumbnailId' | 'path' | 'state'
> &
	Partial<Pick<SearchHit, 'matchField' | 'matchLabel' | 'snippet'>>;

export interface MiniStamp {
	status: 'due' | 'overdue' | 'withdrawn';
	label: string;
}

/** Blue Lent / Due today, red Overdue, grey Gone; none at home. */
export function miniStampFor(state: ItemState): MiniStamp | null {
	if (state.status === 'gone') return { status: 'withdrawn', label: 'Gone' };
	const loan = state.loan;
	if (state.status !== 'lent' || !loan) return null;
	if (loan.overdue) return { status: 'overdue', label: 'Overdue' };
	return { status: 'due', label: loan.dueToday ? 'Due today' : 'Lent' };
}

/** The path as one line, Rooms first: "Basement › Shelf A › Box 3". */
export function pathLine(path: readonly ItemPathSegment[]): string {
	return path.map((s) => s.name).join(' › ');
}

/** Fields the row shows already (name, path, call number): no match line for them. */
const SHOWN_FIELDS = new Set(['name', 'location', 'asset_id']);

/** "Serial: XK-22" with the matched pieces; null when the best match is the name, path or call number. */
export function matchLineFor(
	item: Pick<RowItem, 'matchField' | 'matchLabel' | 'snippet'>
): { label: string; parts: SnippetPart[] } | null {
	const { matchField, matchLabel, snippet } = item;
	if (!matchField || SHOWN_FIELDS.has(matchField) || !matchLabel || !snippet?.length) return null;
	return { label: matchLabel, parts: snippet };
}

/** A list entry from outside the index (a barcode's items, an asset ID's holders). */
export interface ListedItem {
	id: string;
	name: string;
	assetId: string | null;
	thumbnailId: string | null;
	archived: boolean;
	path: ItemPathSegment[];
	quantity?: number;
	/** The state the server read; without it, archived still reads Gone. */
	state?: ItemState | null;
}

/** The row for `entry`, with its state for the mini stamp. */
export function rowItemOf(entry: ListedItem): RowItem {
	return {
		id: entry.id,
		name: entry.name,
		assetId: entry.assetId,
		quantity: entry.quantity ?? 1,
		thumbnailId: entry.thumbnailId,
		path: entry.path,
		state: entry.state ?? { status: entry.archived ? 'gone' : 'home', loan: null },
	};
}
