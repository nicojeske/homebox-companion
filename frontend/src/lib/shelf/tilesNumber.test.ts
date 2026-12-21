import { describe, expect, it } from 'vitest';
import type { ShelfSessionRecord } from '$lib/services/shelfSessionStore';
import { canPrintTag, newTile, setTileNumber } from './tiles';

const record = (): ShelfSessionRecord =>
	({
		tiles: [newTile('a', 'p1'), { ...newTile('b', 'p2'), kind: 'several' }],
	}) as ShelfSessionRecord;

describe('tile numbering', () => {
	it('sets the number on a one-thing tile once', () => {
		const r = record();
		expect(setTileNumber(r, 'a', '001-281')).toBe(true);
		expect(r.tiles[0].number).toBe('001-281');
		expect(setTileNumber(r, 'a', '001-999')).toBe(false);
		expect(r.tiles[0].number).toBe('001-281');
	});
	it('refuses several-things and missing tiles', () => {
		const r = record();
		expect(setTileNumber(r, 'b', '001-281')).toBe(false);
		expect(setTileNumber(r, 'zz', '001-281')).toBe(false);
	});
	it('Print tag is offered only on an unnumbered one-thing tile', () => {
		const r = record();
		expect(canPrintTag(r.tiles[0])).toBe(true);
		expect(canPrintTag(r.tiles[1])).toBe(false);
		setTileNumber(r, 'a', '001-281');
		expect(canPrintTag(r.tiles[0])).toBe(false);
	});
});
