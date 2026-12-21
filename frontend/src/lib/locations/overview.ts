/**
 * The Locations screen's data (spec #43): the flat overview from the server as Room cards, the
 * outline each card shows, and the filter. Pure; the parts render what these return.
 */
import type { LocationOverviewEntry } from '$lib/api/locations';

export interface PlaceNode extends LocationOverviewEntry {
	children: PlaceNode[];
}

/** One run link under an outline row; `deeper` is a level below the row's own sub-locations. */
export interface RunLink {
	node: PlaceNode;
	deeper: boolean;
	hit: boolean;
}

export interface OutlineRow {
	node: PlaceNode;
	hit: boolean;
	deeper: RunLink[];
}

export interface RoomView {
	room: PlaceNode;
	/** The Room's own name matches the filter. */
	roomHit: boolean;
	rows: OutlineRow[];
	filtering: boolean;
}

const byName = (a: { name: string }, b: { name: string }) =>
	a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });

/** The Rooms (top-level locations) A-Z, each with its sub-locations A-Z below. */
export function buildRooms(entries: readonly LocationOverviewEntry[]): PlaceNode[] {
	const nodes = new Map<string, PlaceNode>(entries.map((e) => [e.id, { ...e, children: [] }]));
	const rooms: PlaceNode[] = [];
	for (const node of nodes.values()) {
		if (node.parentId === null) rooms.push(node);
		else nodes.get(node.parentId)?.children.push(node);
	}
	for (const node of nodes.values()) node.children.sort(byName);
	return rooms.sort(byName);
}

/** "51 items · 2 lent": a typed count line, a zero lent count left out. */
export function countLine(place: Pick<LocationOverviewEntry, 'itemCount' | 'lentCount'>): string {
	const items = `${place.itemCount} ${place.itemCount === 1 ? 'item' : 'items'}`;
	return place.lentCount > 0 ? `${items} · ${place.lentCount} lent` : items;
}

function runOf(
	node: PlaceNode,
	keep: (n: PlaceNode) => boolean,
	isHit: (n: PlaceNode) => boolean
): RunLink[] {
	const run: RunLink[] = [];
	const walk = (nodes: PlaceNode[], depth: number) => {
		for (const child of nodes) {
			if (keep(child)) run.push({ node: child, deeper: depth > 0, hit: isHit(child) });
			walk(child.children, depth + 1);
		}
	};
	walk(node.children, 0);
	return run;
}

/** A Room's outline: its direct sub-locations, each with the run of everything below it. */
export function outlineOf(room: PlaceNode): OutlineRow[] {
	return room.children.map((node) => ({
		node,
		hit: false,
		deeper: runOf(
			node,
			() => true,
			() => false
		),
	}));
}

/**
 * The Rooms to show for a filter over names (case-insensitive). Empty filter: every Room with its
 * full outline. Otherwise only Rooms holding a match (or matching themselves), and in them only
 * the matches and their ancestors, matches flagged `hit`.
 */
export function filterRooms(rooms: readonly PlaceNode[], text: string): RoomView[] {
	const needle = text.trim().toLocaleLowerCase();
	if (!needle) {
		return rooms.map((room) => ({ room, roomHit: false, rows: outlineOf(room), filtering: false }));
	}
	const isHit = (n: PlaceNode) => n.name.toLocaleLowerCase().includes(needle);
	const keeps = new Map<string, boolean>();
	const keep = (n: PlaceNode): boolean => {
		// Every child is visited (no short-circuit): each needs its own entry.
		const found = n.children.map(keep).some(Boolean) || isHit(n);
		keeps.set(n.id, found);
		return found;
	};
	const views: RoomView[] = [];
	for (const room of rooms) {
		if (!keep(room)) continue;
		const rows: OutlineRow[] = room.children
			.filter((child) => keeps.get(child.id))
			.map((node) => ({
				node,
				hit: isHit(node),
				deeper: runOf(node, (n) => keeps.get(n.id) === true, isHit),
			}));
		views.push({ room, roomHit: isHit(room), rows, filtering: true });
	}
	return views;
}
