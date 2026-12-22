import { describe, expect, it } from 'vitest';
import { newSessionRecord, type ShelfCardRecord } from '$lib/services/shelfSessionStore';
import { cardRows, itemsHeading, openTileRows, splitNumber } from './review';
import { addTile, setTileResult } from './tiles';

const card = (id: string, over: Record<string, unknown> = {}): ShelfCardRecord => ({
	id,
	tileId: 't',
	photoIds: ['p1', 'p2'],
	form: {
		fields: {
			name: { value: 'Hinge', source: 'ai', pills: [] },
			description: { value: 'Brass hinge', source: 'ai', pills: [] },
			assetTag: { value: '', source: null, pills: [] },
		},
		location: { id: 'loc', path: 'Garage › Shelf 2', source: null },
		tags: [],
		lookup: null,
		...over,
	} as never,
});

describe('review', () => {
	it('rows: name, description when no Tags, Tags when any, number or none', () => {
		const r = newSessionRecord('loc', 'review', 0);
		r.cards = [
			card('a'),
			card('b', {
				tags: [
					{ id: '1', name: 'Tools' },
					{ id: '2', name: 'Brass' },
				],
			}),
		];
		r.cards[1].form.fields.assetTag.value = '001-281';
		r.cards[1].form.fields.name.value = '  ';
		const rows = cardRows(r, () => null);
		expect(rows[0]).toMatchObject({
			position: 1,
			name: 'Hinge',
			sub: 'Brass hinge',
			photoId: 'p1',
			number: null,
			pin: null,
		});
		expect(rows[1]).toMatchObject({
			position: 2,
			name: null,
			sub: 'Tools, Brass',
			number: '001-281',
		});
	});

	it('a card whose location differs from the shelf carries its own path', () => {
		const r = newSessionRecord('loc', 'review', 0);
		r.cards = [card('a', { location: { id: 'other', path: 'Old path', source: null } })];
		expect(cardRows(r, (id) => (id === 'other' ? 'Attic › Box' : null))[0].pin).toBe('Attic › Box');
	});

	it('tiles without items are rows with place, photo, what happened and why', () => {
		const r = newSessionRecord('loc', 'review', 0);
		const ids = ['a', 'b', 'c', 'd', 'e'].map((p) => addTile(r, p).id);
		setTileResult(r, ids[0], { cards: [card('x')] });
		setTileResult(r, ids[1], { failed: true, reason: 'No connection' });
		setTileResult(r, ids[3], { cards: [] });
		setTileResult(r, ids[4], { failed: true });
		expect(openTileRows(r)).toMatchObject([
			{
				tileId: ids[1],
				position: 2,
				kind: 'failed',
				title: "Tile 2 couldn't be read",
				reason: 'No connection',
				photoId: 'b',
			},
			{ position: 3, kind: 'unread', title: "Tile 3 hasn't been read yet", reason: null },
			{ position: 4, kind: 'empty', title: 'Tile 4: nothing found', photoId: 'd' },
			// Stored before the reason was kept.
			{ position: 5, kind: 'failed', reason: null },
		]);
	});

	it('splits a number and words the heading', () => {
		expect(splitNumber('001-281')).toEqual({ head: '001', tail: '281' });
		expect(splitNumber('999')).toEqual({ head: '', tail: '999' });
		expect(itemsHeading(0)).toBe('No items yet');
		expect(itemsHeading(1)).toBe('1 item');
		expect(itemsHeading(3)).toBe('3 items');
	});
});
