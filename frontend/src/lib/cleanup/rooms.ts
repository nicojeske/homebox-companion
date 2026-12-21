import { NO_ROOM, type ProblemRow, type RoomCount } from '$lib/api/cleanup';

/** A Room's header in a walk kind's list, with its rows. */
export interface RoomGroup {
	id: string;
	name: string;
	count: number;
	rows: ProblemRow[];
	/** Rows with no Room can be fixed but not walked. */
	walkable: boolean;
}

/** Rows grouped under their Room (an item directly in a Room sits under it): Rooms A to Z, "No room" last. */
export function groupByRoom(rows: readonly ProblemRow[]): RoomGroup[] {
	const byId = new Map<string, RoomGroup>();
	for (const r of rows) {
		const id = r.room?.id ?? NO_ROOM;
		let group = byId.get(id);
		if (!group) {
			group = {
				id,
				name: r.room?.name ?? 'No room',
				count: 0,
				rows: [],
				walkable: id !== NO_ROOM,
			};
			byId.set(id, group);
		}
		group.rows.push(r);
		group.count++;
	}
	return [...byId.values()].sort((a, b) =>
		a.id === NO_ROOM
			? 1
			: b.id === NO_ROOM
				? -1
				: a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
	);
}

/** `/cleanup/walk/<room id>`: the Room walk (touch devices only). */
export function walkHref(roomId: string): string {
	return `/cleanup/walk/${encodeURIComponent(roomId)}`;
}

/** The Rooms with open walk problems and how many each has (all walk kinds), A to Z; "No room" is not walkable. */
export function walkRooms(
	rooms: Record<string, RoomCount[]>,
	walkKeys: readonly string[]
): { id: string; name: string; count: number }[] {
	const byId = new Map<string, { id: string; name: string; count: number }>();
	for (const key of walkKeys) {
		for (const r of rooms[key] ?? []) {
			if (r.id === NO_ROOM || r.count <= 0) continue;
			const known = byId.get(r.id);
			if (known) known.count += r.count;
			else byId.set(r.id, { id: r.id, name: r.name, count: r.count });
		}
	}
	return [...byId.values()].sort((a, b) =>
		a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
	);
}
