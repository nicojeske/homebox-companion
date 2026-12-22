/**
 * Matching a typed Tag name against the Tags that exist in Homebox (spec #40, Tag picker).
 * Pure: the picker and its callers (a suggested Tag name, later quick-add) share it.
 */

/** A Tag as the matcher needs it. */
export interface TagLike {
	id: string;
	name: string;
	/** Items carrying it, from the tag list. */
	itemCount?: number;
}

/** Longest Edit distance that still counts as "close" and the shortest name it applies to. */
const MAX_DISTANCE = 2;
const MIN_LENGTH_FOR_DISTANCE = 5;

/** Lower-case, trimmed, punctuation (`- _ . , / &`) dropped, runs of spaces collapsed. */
export function normalise(name: string): string {
	return name
		.toLowerCase()
		.replace(/[-_.,/&]/g, '')
		.replace(/\s+/g, ' ')
		.trim();
}

/**
 * What two names are compared by: the normalised form without its spaces, so "power tools" and
 * "Power-Tools" are the same Tag (both `powertools`).
 */
export function matchKey(name: string): string {
	return normalise(name).replace(/ /g, '');
}

/** Levenshtein distance between two strings. */
export function editDistance(a: string, b: string): number {
	if (a === b) return 0;
	let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
	for (let i = 1; i <= a.length; i++) {
		const row = [i];
		for (let j = 1; j <= b.length; j++) {
			const cost = a[i - 1] === b[j - 1] ? 0 : 1;
			row[j] = Math.min(previous[j] + 1, row[j - 1] + 1, previous[j - 1] + cost);
		}
		previous = row;
	}
	return previous[b.length];
}

/** The two keys differ only by a trailing "s" or "es". */
function pluralApart(a: string, b: string): boolean {
	const [short, long] = a.length <= b.length ? [a, b] : [b, a];
	if (short.length < 2) return false;
	return long === `${short}s` || long === `${short}es`;
}

/** Two different names that are close enough that the typed one is probably the existing one. */
export function isNearDuplicate(typed: string, existing: string): boolean {
	const a = matchKey(typed);
	const b = matchKey(existing);
	if (!a || !b || a === b) return false;
	if (pluralApart(a, b)) return true;
	return (
		a.length >= MIN_LENGTH_FOR_DISTANCE &&
		b.length >= MIN_LENGTH_FOR_DISTANCE &&
		editDistance(a, b) <= MAX_DISTANCE
	);
}

/** What typing `typed` means against the existing Tags. */
export type TagResolution =
	| { kind: 'empty' }
	/** The typed name normalises to an existing Tag: pick it, no Create row. */
	| { kind: 'existing'; tag: TagLike }
	/** Nothing matches: offer Create. `nearDuplicates` (closest first) flag it. */
	| { kind: 'create'; name: string; nearDuplicates: TagLike[] };

/** Resolve a typed (or suggested) Tag name. Trailing/leading space is dropped from a created name. */
export function resolveTagName(typed: string, tags: readonly TagLike[]): TagResolution {
	const key = matchKey(typed);
	if (!key) return { kind: 'empty' };
	const same = tags.find((tag) => matchKey(tag.name) === key);
	if (same) return { kind: 'existing', tag: same };
	const nearDuplicates = tags
		.filter((tag) => isNearDuplicate(typed, tag.name))
		.sort(
			(x, y) =>
				editDistance(key, matchKey(x.name)) - editDistance(key, matchKey(y.name)) ||
				x.name.localeCompare(y.name)
		);
	return { kind: 'create', name: typed.trim().replace(/\s+/g, ' '), nearDuplicates };
}

/** One row of the picker's list. */
export type TagRow =
	/** `group`: the heading it stands under while the box is empty. */
	| { kind: 'tag'; tag: TagLike; group?: 'Recent' | 'Most used' }
	| { kind: 'create'; name: string; nearDuplicates: TagLike[] };

/** How many Tags an empty box offers. */
const EMPTY_BOX_ROWS = 8;

/** Recent first, then the Tags on the most items, up to 8 in all; no Tag twice. */
function emptyBoxRows(
	tags: readonly TagLike[],
	available: readonly TagLike[],
	recent: readonly TagLike[]
): TagRow[] {
	const byId = new Map(available.map((tag) => [tag.id, tag]));
	const rows: TagRow[] = [];
	const add = (tag: TagLike, group: 'Recent' | 'Most used') => {
		if (rows.length < EMPTY_BOX_ROWS && byId.delete(tag.id)) rows.push({ kind: 'tag', tag, group });
	};
	for (const { id } of recent) {
		const tag = tags.find((t) => t.id === id);
		if (tag) add(tag, 'Recent');
	}
	[...available]
		.sort((x, y) => (y.itemCount ?? 0) - (x.itemCount ?? 0) || x.name.localeCompare(y.name))
		.forEach((tag) => add(tag, 'Most used'));
	return rows;
}

/**
 * The rows for what is typed, top row first (Enter picks it). Tags already chosen are left out.
 * A normalised match comes first; then Tags whose name contains the text (case-insensitive) or is
 * close to it; the Create row last, only when nothing matched by normalising. With an empty box
 * the rows are `recent`, then the most used Tags.
 */
export function pickerRows(
	typed: string,
	tags: readonly TagLike[],
	selectedIds: ReadonlySet<string>,
	recent: readonly TagLike[]
): TagRow[] {
	const available = tags.filter((tag) => !selectedIds.has(tag.id));
	if (!typed.trim()) return emptyBoxRows(tags, available, recent);
	const resolution = resolveTagName(typed, tags);
	const rows: TagRow[] = [];
	const seen = new Set<string>();
	const add = (tag: TagLike) => {
		if (seen.has(tag.id) || selectedIds.has(tag.id)) return;
		seen.add(tag.id);
		rows.push({ kind: 'tag', tag });
	};
	if (resolution.kind === 'existing') add(resolution.tag);
	if (resolution.kind === 'create') resolution.nearDuplicates.forEach(add);
	const lower = typed.trim().toLowerCase();
	const key = matchKey(typed);
	available
		.filter((tag) => tag.name.toLowerCase().includes(lower) || matchKey(tag.name).includes(key))
		.sort((x, y) => x.name.localeCompare(y.name))
		.forEach(add);
	if (resolution.kind === 'create') {
		// The flag only names a Tag the list offers: one already chosen is no alternative.
		const nearDuplicates = resolution.nearDuplicates.filter((tag) => !selectedIds.has(tag.id));
		rows.push({ kind: 'create', name: resolution.name, nearDuplicates });
	}
	return rows;
}
