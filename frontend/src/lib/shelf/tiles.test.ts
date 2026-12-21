import { describe, expect, it } from 'vitest';
import { newSessionRecord } from '$lib/services/shelfSessionStore';
import {
	addPhotoToTile,
	addTile,
	checkFile,
	photoCount,
	removePhoto,
	roomFor,
	setTileKind,
} from './tiles';

const rec = () => newSessionRecord('loc', 'capture', 0);

describe('tiles', () => {
	it('a first photo makes tile 1, one thing, and marks it', () => {
		const r = rec();
		const t = addTile(r, 'p1');
		expect(r.tiles).toEqual([t]);
		expect(t).toMatchObject({ kind: 'one', photoIds: ['p1'], number: null, analysed: false });
		expect(r.marks.tile).toBe(t.id);
	});

	it('+ photo adds to the same tile and the first stays primary', () => {
		const r = rec();
		const t = addTile(r, 'p1');
		expect(addPhotoToTile(r, t.id, 'p2')).toBe(true);
		expect(r.tiles[0].photoIds).toEqual(['p1', 'p2']);
		expect(photoCount(r)).toBe(2);
	});

	it('removing the first photo promotes the next; removing the last drops the tile', () => {
		const r = rec();
		const t = addTile(r, 'p1');
		addPhotoToTile(r, t.id, 'p2');
		expect(removePhoto(r, t.id, 'p1')).toEqual(['p1']);
		expect(r.tiles[0].photoIds).toEqual(['p2']);
		expect(removePhoto(r, t.id, 'p2')).toEqual(['p2']);
		expect(r.tiles).toEqual([]);
		expect(r.marks.tile).toBeNull();
	});

	it('removing a tile moves the mark to the newest one-thing tile left', () => {
		const r = rec();
		const a = addTile(r, 'p1');
		const b = addTile(r, 'p2');
		expect(r.marks.tile).toBe(b.id);
		removePhoto(r, b.id, 'p2');
		expect(r.marks.tile).toBe(a.id);
	});

	it('switches to several things and back; several takes no more photos', () => {
		const r = rec();
		const t = addTile(r, 'p1');
		expect(setTileKind(r, t.id, 'several')).toBe(true);
		expect(r.tiles[0].kind).toBe('several');
		expect(addPhotoToTile(r, t.id, 'p2')).toBe(false);
		expect(setTileKind(r, t.id, 'one')).toBe(true);
		expect(addPhotoToTile(r, t.id, 'p2')).toBe(true);
	});

	it('several things moves the mark away from the tile', () => {
		const r = rec();
		const a = addTile(r, 'p1');
		const b = addTile(r, 'p2');
		setTileKind(r, b.id, 'several');
		expect(r.marks.tile).toBe(a.id);
	});

	it('refuses to switch with more than one photo, or once analysed', () => {
		const r = rec();
		const t = addTile(r, 'p1');
		addPhotoToTile(r, t.id, 'p2');
		expect(setTileKind(r, t.id, 'several')).toBe(false);
		removePhoto(r, t.id, 'p2');
		r.tiles[0].analysed = true;
		expect(setTileKind(r, t.id, 'several')).toBe(false);
	});

	it('enforces the photo count and file size with a clear message', () => {
		const limits = { maxImages: 2, maxFileSizeMb: 1 };
		const big = new File([new Uint8Array(1024 * 1024 + 1)], 'big.jpg');
		const ok = new File(['x'], 'ok.jpg');
		expect(checkFile(ok, 0, limits)).toBeNull();
		expect(checkFile(ok, 2, limits)).toBe('Maximum 2 images allowed');
		expect(checkFile(big, 0, limits)).toBe('File big.jpg is too large (max 1MB)');
		expect(roomFor(1, limits)).toBe(1);
		expect(roomFor(5, limits)).toBe(0);
	});
});

describe('markTile', () => {
	it('moves the mark to a one-thing tile only', async () => {
		const { markTile, addTile, setTileKind } = await import('./tiles');
		const r = {
			tiles: [],
			marks: { tile: null, card: null },
		} as unknown as import('$lib/services/shelfSessionStore').ShelfSessionRecord;
		const a = addTile(r, 'p1');
		const b = addTile(r, 'p2');
		expect(r.marks.tile).toBe(b.id);
		expect(markTile(r, a.id)).toBe(true);
		expect(r.marks.tile).toBe(a.id);
		setTileKind(r, b.id, 'several');
		expect(markTile(r, b.id)).toBe(false);
		expect(r.marks.tile).toBe(a.id);
	});
});
