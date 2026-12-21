import { describe, expect, it } from 'vitest';
import type { ProblemGroup, ProblemRow } from '$lib/api/cleanup';
import { buildQueue, oneAtATimeHref, parseQueueScope, queueableKinds } from './queue';

const row = (
	itemId: string,
	kind: ProblemRow['kind'],
	room: { id: string; name: string } | null,
	path: string[],
	name = itemId
): ProblemRow => ({
	kind,
	itemId,
	name,
	imageId: null,
	assetId: '',
	path,
	room,
	reason: null,
	reasonKind: null,
	sharedWith: 0,
});

const KITCHEN = { id: 'k', name: 'Kitchen' };
const GARAGE = { id: 'g', name: 'Garage' };
const group = (id: string, room = GARAGE): ProblemGroup => ({
	kind: 'duplicate',
	id,
	reasons: ['name'],
	places: [],
	members: [
		{ itemId: id, name: 'Kabel', imageId: null, assetId: '', path: [room.name], room },
		{ itemId: `${id}2`, name: 'Kabel', imageId: null, assetId: '', path: [room.name], room },
	],
});

const rows = {
	notTagged: [
		row('a', 'not_tagged', KITCHEN, ['Kitchen', 'Shelf'], 'Zeta'),
		row('b', 'not_tagged', GARAGE, ['Garage', 'Rack'], 'Beta'),
		row('c', 'not_tagged', KITCHEN, ['Kitchen', 'Shelf'], 'Alpha'),
		row('n', 'not_tagged', null, ['Loose']),
	],
	noPhoto: [row('d', 'no_photo', GARAGE, ['Garage'])],
	vague: [row('v', 'vague_name', KITCHEN, ['Kitchen'])],
};

describe('buildQueue', () => {
	it('walks kinds Room by Room (A-Z, kinds in home order, items by path then name), then desk kinds', () => {
		const q = buildQueue({
			kinds: ['notTagged', 'noPhoto', 'duplicates', 'vague'],
			rows,
			groups: { duplicates: [group('x')] },
			room: null,
		});
		expect(q.map((e) => e.itemId ?? e.group?.id)).toEqual([
			'b', // Garage: not tagged
			'd', // Garage: no photo
			'c', // Kitchen: not tagged, Alpha before Zeta
			'a',
			'n', // no room last
			'x', // desk kinds in the home's order
			'v',
		]);
	});

	it('is scoped to a Room and a set of kinds, whatever the kinds are', () => {
		const q = buildQueue({
			kinds: ['notTagged'],
			rows,
			groups: {},
			room: 'k',
		});
		expect(q.map((e) => e.itemId)).toEqual(['c', 'a']);
	});

	it('keeps a group when any member is in the Room, and gives every entry a unique key', () => {
		const q = buildQueue({
			kinds: ['duplicates', 'vague'],
			rows,
			groups: { duplicates: [group('x'), group('y', KITCHEN)] },
			room: 'g',
		});
		expect(q.map((e) => e.kind)).toEqual(['duplicates']);
		const all = buildQueue({
			kinds: ['notTagged', 'duplicates'],
			rows,
			groups: { duplicates: [group('x')] },
			room: null,
		});
		expect(new Set(all.map((e) => e.key)).size).toBe(all.length);
	});
});

describe('the queue URL', () => {
	it('round-trips the scope and defaults to every built kind', () => {
		const href = oneAtATimeHref({ kinds: ['noPhoto', 'vague'], room: 'k', in: 'loc 1' });
		expect(parseQueueScope(new URL(href, 'http://x').searchParams)).toEqual({
			kinds: ['noPhoto', 'vague'],
			room: 'k',
			in: 'loc 1',
		});
		const all = parseQueueScope(new URLSearchParams('kinds=bogus,shared'));
		expect(all).toEqual({ kinds: queueableKinds(), room: null, in: null });
		expect(all.kinds).toContain('notTagged');
		expect(all.kinds).not.toContain('shared');
	});
});
