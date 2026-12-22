import { describe, expect, it } from 'vitest';
import {
	newSessionRecord,
	type ShelfCardRecord,
	type ShelfSessionRecord,
} from '$lib/services/shelfSessionStore';
import { cardsOfTile, leaveOut, leftOutRows, putBack, reasonText } from './leftOut';
import { addTile, removeTile, setTileResult } from './tiles';

const card = (tileId: string, name: string): ShelfCardRecord =>
	({
		id: `c-${name}`,
		tileId,
		photoIds: ['p'],
		form: { fields: { name: { value: name, source: 'ai', pills: [] } } },
	}) as unknown as ShelfCardRecord;

function setup(): { r: ShelfSessionRecord; a: string; b: string } {
	const r = newSessionRecord('loc', 'review', 0);
	const a = addTile(r, 'p1').id;
	const b = addTile(r, 'p2').id;
	setTileResult(r, a, { cards: [card(a, 'A1'), card(a, 'A2'), card(a, 'A3')] });
	setTileResult(r, b, { cards: [card(b, 'B1')] });
	return { r, a, b };
}
const names = (r: ShelfSessionRecord) => r.cards.map((c) => c.id.slice(2));

describe('left out', () => {
	it('leaves a card out as "removed" and keeps it off the list', () => {
		const { r } = setup();
		expect(leaveOut(r, 'c-A2')).toBe(true);
		expect(names(r)).toEqual(['A1', 'A3', 'B1']);
		expect(leftOutRows(r)).toEqual([
			{
				id: 'c-A2',
				name: 'A2',
				photoId: 'p',
				reason: 'removed',
				updated: false,
				error: null,
				photoIssue: null,
			},
		]);
		expect(leaveOut(r, 'c-A2')).toBe(false);
	});

	it('puts a card back at its list position', () => {
		const { r } = setup();
		leaveOut(r, 'c-A2');
		expect(putBack(r, 'c-A2')).toBe(true);
		expect(names(r)).toEqual(['A1', 'A2', 'A3', 'B1']);
		expect(r.leftOut).toEqual([]);
		expect(putBack(r, 'c-A2')).toBe(false);
	});

	it('restores in place whatever order cards were put back in', () => {
		const { r } = setup();
		leaveOut(r, 'c-A1');
		leaveOut(r, 'c-A3');
		leaveOut(r, 'c-B1');
		putBack(r, 'c-B1');
		putBack(r, 'c-A3');
		putBack(r, 'c-A1');
		expect(names(r)).toEqual(['A1', 'A2', 'A3', 'B1']);
	});

	it('puts a whole-tile leave-out back in tile order', () => {
		const { r, a } = setup();
		['c-A1', 'c-A2', 'c-A3'].forEach((id) => leaveOut(r, id));
		expect(names(r)).toEqual(['B1']);
		putBack(r, 'c-A2');
		expect(names(r)).toEqual(['A2', 'B1']);
		expect(cardsOfTile(r, a)).toBe(3);
	});

	it('clears the mark when the marked card leaves', () => {
		const { r } = setup();
		r.marks.card = 'c-A1';
		leaveOut(r, 'c-A1');
		expect(r.marks.card).toBeNull();
	});

	it('words the reasons other tickets set', () => {
		const { r } = setup();
		leaveOut(r, 'c-A3', { kind: 'same', cardId: 'c-A1' });
		leaveOut(r, 'c-B1', {
			kind: 'have',
			itemId: 'i1',
			itemName: 'Drill',
			will: 'moves here, +1 photo, +tag',
		});
		expect(leftOutRows(r).map((x) => x.reason)).toEqual([
			'same as card 1',
			'already have it · will update: moves here, +1 photo, +tag',
		]);
		expect(reasonText({ kind: 'same', cardId: 'gone' }, r)).toBe('same as another card');
	});

	it('removing a tile drops its left-out entries too', () => {
		const { r, a } = setup();
		leaveOut(r, 'c-A1');
		removeTile(r, a);
		expect(r.leftOut).toEqual([]);
		expect(names(r)).toEqual(['B1']);
	});

	it('a card left out keeps no tag number: it is a spare again, and Put back does not restore it', () => {
		const { r } = setup();
		const tagged = r.cards.find((c) => c.id === 'c-A2')!;
		tagged.form.fields.assetTag = { value: '001-007', source: null, pills: [] };
		tagged.form.moveFrom = { id: 'i', name: 'Old', isLocation: false };
		leaveOut(r, 'c-A2');
		const entry = r.leftOut[0].card;
		expect(entry.form.fields.assetTag.value).toBe('');
		expect(entry.form.moveFrom).toBeNull();
		putBack(r, 'c-A2');
		expect(r.cards.find((c) => c.id === 'c-A2')!.form.fields.assetTag.value).toBe('');
	});

	it('an "already have it" entry keeps its number: Submit all moves the tag onto the item', () => {
		const { r } = setup();
		const tagged = r.cards.find((c) => c.id === 'c-A2')!;
		tagged.form.fields.assetTag = { value: '001-007', source: null, pills: [] };
		leaveOut(r, 'c-A2', { kind: 'have', itemId: 'x', itemName: 'X', will: '+1 photo' });
		expect(r.leftOut[0].card.form.fields.assetTag.value).toBe('001-007');
	});
});
