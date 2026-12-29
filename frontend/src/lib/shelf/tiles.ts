/**
 * The tile model of Capture (spec #46): plain functions over the session record, so every change
 * goes through `shelfSession.update`. A tile is one thing (default; several photos of it, the
 * first is primary) or several things (one photo, read into a card per item at Find items).
 * Number, barcode and the mark are filled by the scan tickets; the analysed flag by Find items.
 */
import type {
	ShelfCardRecord,
	ShelfSessionRecord,
	ShelfTileRecord,
} from '$lib/services/shelfSessionStore';
import { isOpenTile, numberHolder } from './numbers';

export { isOpenTile };

export interface CaptureLimits {
	maxImages: number;
	maxFileSizeMb: number;
}

export const DEFAULT_LIMITS: CaptureLimits = { maxImages: 30, maxFileSizeMb: 10 };

export function newTile(id: string, photoId: string): ShelfTileRecord {
	return { id, photoIds: [photoId], kind: 'one', number: null, barcode: null, analysed: false };
}

function clearOutcome(tile: ShelfTileRecord): void {
	delete tile.outcome;
	delete tile.reason;
}

/** Photos in all, across every tile. */
export function photoCount(record: ShelfSessionRecord): number {
	return record.tiles.reduce((n, t) => n + t.photoIds.length, 0);
}

/** How many more photos fit. */
export function roomFor(count: number, limits: CaptureLimits): number {
	return Math.max(0, limits.maxImages - count);
}

/** Why a file cannot be added (a message for a toast), or null when it can. */
export function checkFile(file: File, count: number, limits: CaptureLimits): string | null {
	if (count >= limits.maxImages) return `Maximum ${limits.maxImages} images allowed`;
	if (file.size > limits.maxFileSizeMb * 1024 * 1024)
		return `File ${file.name} is too large (max ${limits.maxFileSizeMb} MB)`;
	return null;
}

/** A tile a scan can go on: one thing, and no card was made from it yet. */
export function takesScans(tile: ShelfTileRecord): boolean {
	return tile.kind === 'one' && isOpenTile(tile);
}

/**
 * The tile the next scan is for: the marked one, else the newest that can take a scan. A read
 * tile never is: its number and barcode are its card's now. A several-things tile stays marked,
 * so a scan says it takes no tag instead of landing on an earlier tile.
 */
export function markedTile(record: ShelfSessionRecord): ShelfTileRecord | null {
	const marked = record.tiles.find((t) => t.id === record.marks.tile && isOpenTile(t));
	return marked ?? record.tiles.filter(takesScans).at(-1) ?? null;
}

/** The marked tile is gone or read: the mark moves on. */
function moveMark(record: ShelfSessionRecord): void {
	record.marks.tile = markedTile(record)?.id ?? null;
}

/** A new tile with its first photo; it becomes the marked tile. */
export function addTile(record: ShelfSessionRecord, photoId: string): ShelfTileRecord {
	const tile = newTile(crypto.randomUUID(), photoId);
	record.tiles.push(tile);
	record.marks.tile = tile.id;
	return tile;
}

/** + photo: false when the tile is gone, several things, or already read. */
export function addPhotoToTile(
	record: ShelfSessionRecord,
	tileId: string,
	photoId: string
): boolean {
	const tile = record.tiles.find((t) => t.id === tileId);
	if (!tile || tile.kind !== 'one' || tile.analysed) return false;
	tile.photoIds.push(photoId);
	clearOutcome(tile); // a failed tile that changed is new to Find items again
	return true;
}

/** Of these photo ids, the ones no tile, card or left-out entry (or crop) holds any more: safe to delete. */
export function unreferenced(record: ShelfSessionRecord, ids: readonly string[]): string[] {
	const held = new Set<string>();
	for (const t of record.tiles) t.photoIds.forEach((id) => held.add(id));
	const cards = [...record.cards, ...record.leftOut.map((e) => e.card)];
	for (const c of cards) {
		c.photoIds.forEach((id) => held.add(id));
		if (c.crop) {
			held.add(c.crop.originalId);
			if (c.crop.photoId) held.add(c.crop.photoId);
		}
	}
	return ids.filter((id) => !held.has(id));
}

/** Removes a photo; the tile goes with its last one. Returns the photo ids to delete from the store. */
export function removePhoto(record: ShelfSessionRecord, tileId: string, photoId: string): string[] {
	const tile = record.tiles.find((t) => t.id === tileId);
	if (!tile || !tile.photoIds.includes(photoId)) return [];
	tile.photoIds = tile.photoIds.filter((p) => p !== photoId);
	if (tile.photoIds.length === 0) {
		record.tiles = record.tiles.filter((t) => t.id !== tileId);
		if (record.marks.tile === tileId) moveMark(record);
	}
	return unreferenced(record, [photoId]);
}

/**
 * Switches a tile's kind; false when it holds more than one photo (to several) or is analysed.
 * A tag or product barcode can't belong to several things: switching to it drops them.
 */
export function setTileKind(
	record: ShelfSessionRecord,
	tileId: string,
	kind: ShelfTileRecord['kind']
): boolean {
	const tile = record.tiles.find((t) => t.id === tileId);
	if (!tile || tile.analysed) return false;
	if (kind === tile.kind) return true;
	if (kind === 'several' && tile.photoIds.length > 1) return false;
	tile.kind = kind;
	clearOutcome(tile);
	if (kind === 'several') {
		tile.number = null;
		tile.barcode = null;
		tile.moveFrom = null;
	}
	return true;
}

/** What a one-thing tile held, for the Undo of a switch or a removal. */
export interface TileCodes {
	kind: ShelfTileRecord['kind'];
	number: string | null;
	barcode: string | null;
	moveFrom: ShelfTileRecord['moveFrom'];
	/** The tile was the marked one. */
	marked: boolean;
}

export function tileCodes(record: ShelfSessionRecord, tile: ShelfTileRecord): TileCodes {
	const { kind, number, barcode, moveFrom } = tile;
	return { kind, number, barcode, moveFrom, marked: record.marks.tile === tile.id };
}

/**
 * Undo: puts an unread tile back to one thing with its codes. A code scanned on it since stays,
 * and a tag that went onto another tile or card since is not put back twice.
 */
export function restoreCodes(record: ShelfSessionRecord, tileId: string, saved: TileCodes): void {
	const tile = record.tiles.find((t) => t.id === tileId);
	if (!tile || tile.analysed) return;
	if (saved.kind === 'one') tile.kind = 'one';
	if (tile.kind !== 'one') return;
	if (!tile.number && saved.number && !numberHolder(record, saved.number)) {
		tile.number = saved.number;
		tile.moveFrom = saved.moveFrom ?? null;
	}
	tile.barcode ??= saved.barcode;
	if (saved.marked) record.marks.tile = tileId;
}

/** Send scans here (or show a tile's actions): false for a read tile. */
export function markTile(record: ShelfSessionRecord, tileId: string): boolean {
	const tile = record.tiles.find((t) => t.id === tileId);
	if (!tile || !isOpenTile(tile)) return false;
	record.marks.tile = tileId;
	return true;
}

/** Give a tile its tag number; false when it is gone, can take none, or has one. */
export function setTileNumber(record: ShelfSessionRecord, tileId: string, number: string): boolean {
	const tile = record.tiles.find((t) => t.id === tileId);
	if (!tile || !takesScans(tile) || tile.number) return false;
	tile.number = number;
	return true;
}

/** Print tag shows on a one-thing tile that holds no number yet. */
export function canPrintTag(tile: ShelfTileRecord): boolean {
	return tile.kind === 'one' && !tile.number;
}

/** The tiles Find items still has to read (never read, or the read failed), in tile order. */
export function pendingTiles(record: ShelfSessionRecord): ShelfTileRecord[] {
	return record.tiles.filter((t) => !t.analysed);
}

/**
 * Tiles that gave no items yet: the read failed, found nothing, or never happened. Each waits on
 * Review until it is read with success, added by hand or removed; its photos are on no card.
 */
export function openTiles(record: ShelfSessionRecord): ShelfTileRecord[] {
	return record.tiles.filter(isOpenTile);
}

/**
 * A tile as its card is built from it: without its tag number when a card took that number in
 * the meantime (scanned on Review while the tile waited there).
 */
export function tileForCard(record: ShelfSessionRecord, tile: ShelfTileRecord): ShelfTileRecord {
	const cards = [...record.cards, ...record.leftOut.map((e) => e.card)];
	const taken =
		tile.number !== null &&
		cards.some((c) => c.tileId !== tile.id && c.form.fields.assetTag?.value.trim() === tile.number);
	return { ...tile, ...(taken ? { number: null, moveFrom: null } : {}) };
}

/** What Capture's bar does: read the unread tiles, or lead back to Review (`items` cards). */
export type CaptureBar = { kind: 'find'; tiles: number } | { kind: 'back'; items: number };

/** A failed tile is nothing new: Review has its Retry, so with cards the way back wins. */
export function captureBar(record: ShelfSessionRecord): CaptureBar {
	const pending = pendingTiles(record);
	const reviewed =
		record.cards.length > 0 || record.leftOut.length > 0 || record.tiles.some((t) => t.analysed);
	return reviewed && pending.every((t) => t.outcome === 'failed')
		? { kind: 'back', items: record.cards.length }
		: { kind: 'find', tiles: pending.length };
}

/** Puts a tile's cards in the list: tile order, and the AI's order inside a tile. Replaces any it had. */
export function placeCards(
	record: ShelfSessionRecord,
	tileId: string,
	cards: readonly ShelfCardRecord[]
): void {
	const order = (id: string) => record.tiles.findIndex((t) => t.id === id);
	const own = order(tileId);
	if (own < 0) return;
	const rest = record.cards.filter((c) => c.tileId !== tileId);
	let at = rest.findIndex((c) => order(c.tileId) > own);
	if (at < 0) at = rest.length;
	rest.splice(at, 0, ...cards);
	record.cards = rest;
}

/**
 * Records what reading a tile came to: its cards, none (nothing found), or a failure and why. A
 * failed tile is unread again, also one that had found nothing before.
 */
export function setTileResult(
	record: ShelfSessionRecord,
	tileId: string,
	result: { cards: readonly ShelfCardRecord[] } | { failed: true; reason?: string }
): void {
	const tile = record.tiles.find((t) => t.id === tileId);
	if (!tile) return;
	clearOutcome(tile);
	if ('failed' in result) {
		tile.analysed = false;
		tile.outcome = 'failed';
		if (result.reason) tile.reason = result.reason;
		return;
	}
	placeCards(record, tileId, result.cards);
	tile.analysed = true;
	if (result.cards.length === 0) tile.outcome = 'empty';
	else if (record.marks.tile === tileId) moveMark(record);
}

/**
 * Remove (a failed or empty tile, or one removed from Review): the tile and its cards go.
 * Returns the photo ids to delete from the store: not the ones a remaining card still holds
 * (a "Same thing" merge copies a tile's ids onto the earlier card).
 */
export function removeTile(record: ShelfSessionRecord, tileId: string): string[] {
	const tile = record.tiles.find((t) => t.id === tileId);
	if (!tile) return [];
	record.tiles = record.tiles.filter((t) => t.id !== tileId);
	record.cards = record.cards.filter((c) => c.tileId !== tileId);
	record.leftOut = record.leftOut.filter((e) => e.card.tileId !== tileId);
	if (record.marks.tile === tileId) moveMark(record);
	return unreferenced(record, tile.photoIds);
}

/** Undo of Remove on a tile without items: it stands where it was, with its photos and codes. */
export interface RemovedTile {
	tile: ShelfTileRecord;
	index: number;
	/** The tile was the marked one. */
	marked: boolean;
}

/** Puts a removed tile back; a tag that went onto another tile or card since is not put back twice. */
export function restoreTile(
	record: ShelfSessionRecord,
	{ tile, index, marked }: RemovedTile
): void {
	if (record.tiles.some((t) => t.id === tile.id)) return;
	const taken = tile.number !== null && numberHolder(record, tile.number) !== null;
	record.tiles.splice(index, 0, {
		...tile,
		...(taken ? { number: null, moveFrom: null } : {}),
	});
	if (marked) record.marks.tile = tile.id;
}
