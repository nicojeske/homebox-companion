import { describe, expect, it } from 'vitest';
import type { LocationOverviewEntry } from '$lib/api/locations';
import { buildRooms, countLine, filterRooms, outlineOf } from './overview';

function entry(
	id: string,
	name: string,
	parentId: string | null,
	itemCount = 0,
	extra: Partial<LocationOverviewEntry> = {}
): LocationOverviewEntry {
	return {
		id,
		name,
		parentId,
		path: [{ id, name }],
		itemCount,
		lentCount: 0,
		directCount: 0,
		catchAll: false,
		photos: [],
		...extra,
	};
}

const ENTRIES = [
	entry('garage', 'Garage', null, 51, { lentCount: 2, directCount: 3 }),
	entry('attic', 'Attic', null, 0),
	entry('shelf', 'Shelf', 'garage', 10),
	entry('top', 'Top', 'shelf', 6),
	entry('bottom', 'Bottom', 'shelf', 4),
	entry('box', 'Box', 'garage', 3),
	entry('christmas', 'Christmas', 'box', 19),
	entry('lights', 'Lights bag', 'christmas', 5),
	entry('empty', 'Empty one', 'garage', 0),
];

describe('buildRooms', () => {
	it('makes one node per Room in A-Z order with children A-Z', () => {
		const rooms = buildRooms(ENTRIES);
		expect(rooms.map((r) => r.id)).toEqual(['attic', 'garage']);
		expect(rooms[1].children.map((c) => c.id)).toEqual(['box', 'empty', 'shelf']);
	});

	it('keeps a location whose parent is unknown out of the cards instead of losing the rest', () => {
		const rooms = buildRooms([entry('orphan', 'Orphan', 'gone-parent'), entry('r', 'R', null)]);
		expect(rooms.map((r) => r.id)).toEqual(['r']);
	});
});

describe('countLine', () => {
	it('is the typed count, with lent only when there are some', () => {
		expect(countLine(entry('a', 'A', null, 51, { lentCount: 2 }))).toBe('51 items · 2 lent');
		expect(countLine(entry('a', 'A', null, 1))).toBe('1 item');
		expect(countLine(entry('a', 'A', null, 0))).toBe('0 items');
	});
});

describe('outlineOf', () => {
	it('lists the direct sub-locations, with everything deeper as a run, deeper levels flagged', () => {
		const garage = buildRooms(ENTRIES)[1];
		const rows = outlineOf(garage);
		expect(rows.map((r) => r.node.id)).toEqual(['box', 'empty', 'shelf']);
		const box = rows[0];
		expect(box.deeper.map((d) => [d.node.name, d.deeper])).toEqual([
			['Christmas', false],
			['Lights bag', true],
		]);
		expect(rows[2].deeper.map((d) => d.node.name)).toEqual(['Bottom', 'Top']);
		expect(rows[1].deeper).toEqual([]);
	});
});

describe('filterRooms', () => {
	it('is every Room unmarked for an empty filter', () => {
		const result = filterRooms(buildRooms(ENTRIES), '  ');
		expect(result.map((r) => r.room.id)).toEqual(['attic', 'garage']);
		expect(result[1].filtering).toBe(false);
	});

	it('keeps only Rooms holding a match, matches and their ancestors, case-insensitive', () => {
		const result = filterRooms(buildRooms(ENTRIES), 'LIGHTS');
		expect(result.map((r) => r.room.id)).toEqual(['garage']);
		const [row] = result[0].rows;
		expect(row.node.id).toBe('box');
		expect(row.hit).toBe(false);
		expect(row.deeper.map((d) => [d.node.name, d.hit])).toEqual([
			['Christmas', false],
			['Lights bag', true],
		]);
		expect(result[0].filtering).toBe(true);
	});

	it('marks a matching Room and a matching row, and shows only matches below', () => {
		const result = filterRooms(buildRooms(ENTRIES), 'ox');
		expect(result.map((r) => r.room.id)).toEqual(['garage']);
		expect(result[0].rows.map((r) => [r.node.id, r.hit, r.deeper.length])).toEqual([
			['box', true, 0],
		]);
		const byRoom = filterRooms(buildRooms(ENTRIES), 'garage');
		expect(byRoom[0].roomHit).toBe(true);
		expect(byRoom[0].rows).toEqual([]);
	});

	it('keeps every match of a Room, not just the first', () => {
		const [view] = filterRooms(buildRooms(ENTRIES), 'o');
		expect(view.rows.map((r) => r.node.id)).toEqual(['box', 'empty', 'shelf']);
		expect(view.rows[2].deeper.map((d) => d.node.name)).toEqual(['Bottom', 'Top']);
	});

	it('is empty when nothing matches', () => {
		expect(filterRooms(buildRooms(ENTRIES), 'zzz')).toEqual([]);
	});
});
