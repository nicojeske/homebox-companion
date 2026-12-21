import { describe, expect, it } from 'vitest';
import type { ProblemRow } from '$lib/api/cleanup';
import { groupByRoom, walkHref, walkRooms } from './rooms';

const row = (itemId: string, room: ProblemRow['room']): ProblemRow => ({
	kind: 'no_photo',
	itemId,
	name: itemId,
	imageId: null,
	assetId: '',
	path: [],
	room,
	reason: null,
	reasonKind: null,
	sharedWith: 0,
});

describe('groupByRoom', () => {
	it('groups rows under their Room, Rooms A to Z, rows in the given order, with counts', () => {
		const groups = groupByRoom([
			row('a', { id: 'k', name: 'Kitchen' }),
			row('b', { id: 'g', name: 'garage' }),
			row('c', { id: 'k', name: 'Kitchen' }),
		]);
		expect(groups.map((g) => [g.name, g.count, g.rows.map((r) => r.itemId)])).toEqual([
			['garage', 1, ['b']],
			['Kitchen', 2, ['a', 'c']],
		]);
	});

	it('puts items with no Room under "No room", last, and not walkable', () => {
		const groups = groupByRoom([row('a', null), row('b', { id: 'z', name: 'Zed' })]);
		expect(groups.map((g) => [g.id, g.name, g.walkable])).toEqual([
			['z', 'Zed', true],
			['none', 'No room', false],
		]);
	});
});

describe('walkRooms', () => {
	it('adds the walk kinds per Room, A to Z, and leaves out No room', () => {
		const rooms = {
			not_tagged: [
				{ id: 'k', name: 'Kitchen', count: 2 },
				{ id: 'none', name: 'No room', count: 5 },
			],
			no_photo: [
				{ id: 'k', name: 'Kitchen', count: 1 },
				{ id: 'a', name: 'Attic', count: 4 },
			],
			vague_name: [{ id: 'z', name: 'Zed', count: 9 }],
		};
		expect(walkRooms(rooms, ['not_tagged', 'no_photo'])).toEqual([
			{ id: 'a', name: 'Attic', count: 4 },
			{ id: 'k', name: 'Kitchen', count: 3 },
		]);
		expect(walkHref('a b')).toBe('/cleanup/walk/a%20b');
	});
});
