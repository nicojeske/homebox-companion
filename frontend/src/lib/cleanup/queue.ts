/**
 * The queue of One at a time (spec #45): which things to go through and in what order. Computed
 * once when the queue starts. Its scope (kinds, Room) is a plain argument so a Room walk can start
 * one scoped to its own kinds. A kind is shown generically: an item kind has rows, a desk kind of
 * groups has groups; nothing here lists the kinds.
 */
import { NO_ROOM, type ProblemGroup, type ProblemRow } from '$lib/api/cleanup';
import { CLEANUP_KINDS, type CleanupKindId } from './kinds';

/** One thing to look at: an item with a problem, or a group of a desk kind. */
export interface QueueEntry {
	/** Unique in a queue (a kind and what it is about). */
	key: string;
	kind: CleanupKindId;
	itemId?: string;
	row?: ProblemRow;
	group?: ProblemGroup;
	room: { id: string; name: string } | null;
}

export interface QueueScope {
	kinds: CleanupKindId[];
	/** Only things in this Room (a Room's location id), or everything. */
	room: string | null;
	/** The location scope (`?in=`). */
	in: string | null;
}

export interface QueueInput {
	kinds: CleanupKindId[];
	rows: Partial<Record<CleanupKindId, ProblemRow[]>>;
	groups: Partial<Record<CleanupKindId, ProblemGroup[]>>;
	room: string | null;
}

const byText = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: 'base' });

function byPathThenName(a: ProblemRow, b: ProblemRow): number {
	return byText(a.path.join(' › '), b.path.join(' › ')) || byText(a.name, b.name);
}

/** Walk kinds Room by Room (Rooms A to Z, "No room" last), then desk kinds in the home's order. */
export function buildQueue({ kinds, rows, groups, room }: QueueInput): QueueEntry[] {
	const chosen = CLEANUP_KINDS.filter((k) => kinds.includes(k.id));
	const rowEntries = (id: CleanupKindId): QueueEntry[] =>
		(rows[id] ?? [])
			.filter((r) => !room || r.room?.id === room)
			.sort(byPathThenName)
			.map((r) => ({
				key: `${id}:${r.itemId}`,
				kind: id,
				itemId: r.itemId,
				row: r,
				room: r.room,
			}));

	const walk = chosen.filter((k) => k.group === 'walk').flatMap((k) => rowEntries(k.id));
	const roomName = (e: QueueEntry) => e.room?.name ?? '';
	// Stable: kinds stay in the home's order inside a Room.
	const ordered = walk
		.map((e, i) => ({ e, i }))
		.sort((a, b) => {
			const an = a.e.room?.id ?? NO_ROOM;
			const bn = b.e.room?.id ?? NO_ROOM;
			if (an !== bn) {
				if (an === NO_ROOM) return 1;
				if (bn === NO_ROOM) return -1;
				return byText(roomName(a.e), roomName(b.e)) || byText(an, bn);
			}
			return a.i - b.i;
		})
		.map((x) => x.e);

	const desk = chosen
		.filter((k) => k.group === 'desk')
		.flatMap((k): QueueEntry[] =>
			k.groups
				? (groups[k.id] ?? [])
						.filter((g) => !room || g.members.some((m) => m.room?.id === room))
						.map((g) => ({
							key: `${k.id}:${g.id}`,
							kind: k.id,
							group: g,
							room: g.members[0]?.room ?? null,
						}))
				: rowEntries(k.id)
		);

	return [...ordered, ...desk];
}

/** The kinds One at a time can go through: built, and a list of items or of groups. */
export function queueableKinds(): CleanupKindId[] {
	return CLEANUP_KINDS.filter((k) => k.built && (k.problem || k.groups)).map((k) => k.id);
}

/** `/cleanup/one-at-a-time?kinds=...&room=...&in=...`; no `kinds` means every kind. */
export function oneAtATimeHref(scope: Partial<QueueScope> = {}): string {
	const search = new URLSearchParams();
	if (scope.kinds?.length) search.set('kinds', scope.kinds.join(','));
	if (scope.room) search.set('room', scope.room);
	if (scope.in) search.set('in', scope.in);
	const qs = search.toString();
	return `/cleanup/one-at-a-time${qs ? `?${qs}` : ''}`;
}

/** The queue a URL asks for: unknown or unbuilt kinds are dropped; none left means every kind. */
export function parseQueueScope(search: URLSearchParams): QueueScope {
	const all = queueableKinds();
	const asked = (search.get('kinds') ?? '')
		.split(',')
		.filter((id): id is CleanupKindId => all.includes(id as CleanupKindId));
	return {
		kinds: asked.length ? asked : all,
		room: search.get('room') || null,
		in: search.get('in'),
	};
}
