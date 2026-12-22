import { describe, expect, it } from 'vitest';
import {
	newSessionRecord,
	type ShelfCardRecord,
	type ShelfSessionRecord,
} from '$lib/services/shelfSessionStore';
import { FIELD_NAMES } from '$lib/workflows/quickAddForm.svelte';
import {
	duplicateCards,
	lookalikeCount,
	lookalikeOf,
	reasonLine,
	sameThing,
	keepSeparate,
} from './duplicates';
import { leftOutRows, putBack } from './leftOut';
import { addTile, setTileResult } from './tiles';

function card(
	tileId: string,
	id: string,
	values: Record<string, string> = {},
	photoIds = [`p-${id}`]
): ShelfCardRecord {
	const fields = Object.fromEntries(
		FIELD_NAMES.map((n) => [
			n,
			{ value: values[n] ?? (n === 'quantity' ? '1' : ''), source: null, pills: [] },
		])
	);
	return {
		id,
		tileId,
		photoIds,
		form: { fields, location: null, tags: [], lookup: null },
	} as never;
}

function setup(cards: [string, Record<string, string>?][]): ShelfSessionRecord {
	const r = newSessionRecord('loc', 'review', 0);
	const t = addTile(r, 'p1').id;
	setTileResult(r, t, { cards: cards.map(([id, v]) => card(t, id, v)) });
	return r;
}
const answer = (id: string, ...cardIds: string[]) => ({
	id,
	candidates: [],
	matches: cardIds.map((cardId) => ({ cardId, reasons: ['name' as const] })),
});

describe('duplicateCards', () => {
	it('sends name, serial and barcode of every included card in list order', () => {
		const r = setup([
			['a', { name: ' Drill ', serial: 'S1' }],
			['b', { barcode: '4006381333931' }],
		]);
		expect(duplicateCards(r)).toEqual([
			{ id: 'a', name: 'Drill', serial: 'S1', barcode: '' },
			{ id: 'b', name: '', serial: '', barcode: '4006381333931' },
		]);
	});
});

describe('lookalikeOf', () => {
	it('is the earlier card with its place, name and reason', () => {
		const r = setup([
			['a', { name: 'Bosch drill' }],
			['b', { name: 'Bosch drill' }],
		]);
		const res = { b: answer('b', 'a') };
		expect(lookalikeOf(r, res, 'b')).toEqual({
			cardId: 'a',
			position: 1,
			name: 'Bosch drill',
			reasons: ['name'],
		});
		expect(lookalikeCount(r, res)).toBe(1);
		expect(reasonLine(['barcode', 'name'])).toBe('same product barcode · similar name');
	});

	it('is gone when the earlier card left the list or the pair was answered', () => {
		const r = setup([['a'], ['b']]);
		const res = { b: answer('b', 'a') };
		keepSeparate(r, 'b', 'a');
		expect(lookalikeOf(r, res, 'b')).toBeNull();
		expect(lookalikeCount(r, res)).toBe(0);
		const r2 = setup([['a'], ['b']]);
		r2.cards.shift();
		expect(lookalikeOf(r2, res, 'b')).toBeNull();
	});
});

describe('same thing', () => {
	it('leaves the later card out and merges photos, empty fields and the tag onto the earlier', () => {
		const r = setup([
			['a', { name: 'Drill', model: '' }],
			['b', { name: 'Drill 2', model: 'GSR', serial: 'S9', assetTag: '001-044' }],
		]);
		expect(sameThing(r, 'b', 'a')).toBe(true);
		const a = r.cards[0];
		expect(r.cards).toHaveLength(1);
		expect(a.photoIds).toEqual(['p-a', 'p-b']);
		expect(a.form.fields.name.value).toBe('Drill');
		expect(a.form.fields.model.value).toBe('GSR');
		expect(a.form.fields.serial.value).toBe('S9');
		expect(a.form.fields.assetTag.value).toBe('001-044');
		expect(leftOutRows(r)[0].reason).toBe('same as card 1');
	});

	it("keeps the earlier card tag; the later card's tag becomes a spare (the left-out card keeps none)", () => {
		const r = setup([
			['a', { assetTag: '001-001' }],
			['b', { assetTag: '001-002' }],
		]);
		sameThing(r, 'b', 'a');
		expect(r.cards[0].form.fields.assetTag.value).toBe('001-001');
		expect(r.leftOut[0].card.form.fields.assetTag.value).toBe('');
	});

	it('moves Move tag here with the number', () => {
		const r = setup([['a'], ['b', { assetTag: '001-044' }]]);
		r.cards[1].form.moveFrom = { id: 'x', name: 'Old', isLocation: false };
		sameThing(r, 'b', 'a');
		expect(r.cards[0].form.moveFrom).toEqual({ id: 'x', name: 'Old', isLocation: false });
	});

	it('shared tile photos are not added twice', () => {
		const r = setup([['a'], ['b']]);
		r.cards[1].photoIds = ['p-a'];
		sameThing(r, 'b', 'a');
		expect(r.cards[0].photoIds).toEqual(['p-a']);
	});

	it('Put back restores the card and undoes what the earlier card took', () => {
		const r = setup([
			['a', { name: 'Drill' }],
			['b', { model: 'GSR', assetTag: '001-044' }],
		]);
		sameThing(r, 'b', 'a');
		expect(putBack(r, 'b')).toBe(true);
		expect(r.cards.map((c) => c.id)).toEqual(['a', 'b']);
		const a = r.cards[0];
		expect(a.photoIds).toEqual(['p-a']);
		expect(a.form.fields.model.value).toBe('');
		expect(a.form.fields.assetTag.value).toBe('');
		expect(a.form.fields.name.value).toBe('Drill');
	});

	it('Put back leaves a field alone that was edited after the merge', () => {
		const r = setup([['a'], ['b', { model: 'GSR' }]]);
		sameThing(r, 'b', 'a');
		r.cards[0].form.fields.model.value = 'Mine';
		putBack(r, 'b');
		expect(r.cards[0].form.fields.model.value).toBe('Mine');
	});
});
