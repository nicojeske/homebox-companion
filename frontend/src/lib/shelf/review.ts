/**
 * What Review's card list shows (spec #46, #170), as plain data over the session record: the
 * rows (tile order, the AI's order inside a tile) and the notices for tiles that failed or found
 * nothing. The components only draw these; #171 to #179 add their fields (blockers, marks) here.
 */
import type { ShelfSessionRecord } from '$lib/services/shelfSessionStore';

export interface CardRow {
	id: string;
	/** 1-based place in the list (the list order printing uses). */
	position: number;
	/** Null: "No name yet". */
	name: string | null;
	/** Tags joined, else the description; empty when it has neither. */
	sub: string;
	photoId: string | null;
	/** The card's tag number, null: "no tag". */
	number: string | null;
	/** The card's own path when its location differs from the shelf, else null (a pin). */
	pin: string | null;
}

export function cardRows(
	record: ShelfSessionRecord,
	pathOf: (locationId: string) => string | null
): CardRow[] {
	return record.cards.map((card, i) => {
		const { fields, tags, location } = card.form;
		const tagText = tags.map((t) => t.name).join(', ');
		return {
			id: card.id,
			position: i + 1,
			name: fields.name.value.trim() || null,
			sub: tagText || fields.description.value.trim(),
			photoId: card.photoIds[0] ?? null,
			number: fields.assetTag.value.trim() || null,
			pin:
				location && location.id !== record.location ? (pathOf(location.id) ?? location.path) : null,
		};
	});
}

export interface TileNotice {
	tileId: string;
	/** The tile's place on Capture (1-based): "Tile 4". */
	position: number;
	kind: 'failed' | 'empty';
}

/** Tiles Review has to say something about, in tile order. */
export function tileNotices(record: ShelfSessionRecord): TileNotice[] {
	return record.tiles.flatMap((tile, i) =>
		tile.outcome ? [{ tileId: tile.id, position: i + 1, kind: tile.outcome }] : []
	);
}

/** A tag number as the card sets it: "001-281" is `001` over `281`. */
export function splitNumber(number: string): { head: string; tail: string } {
	const at = number.indexOf('-');
	return at < 0
		? { head: '', tail: number }
		: { head: number.slice(0, at), tail: number.slice(at + 1) };
}

export function itemsHeading(count: number): string {
	return `${count} ${count === 1 ? 'item' : 'items'}`;
}
