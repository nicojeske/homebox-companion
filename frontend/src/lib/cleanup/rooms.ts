import { NO_ROOM, type ProblemRow } from '$lib/api/cleanup';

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
