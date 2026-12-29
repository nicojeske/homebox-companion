/**
 * What Review's card list shows (spec #46, #170), as plain data over the session record: the
 * rows (tile order, the AI's order inside a tile) and the rows of the tiles that gave no items
 * (#205). The components only draw these.
 */
import type { ShelfSessionRecord } from '$lib/services/shelfSessionStore';
import { cardBlockers, photoIssueText, type BlockerKind } from './submit';
import type { ThumbBox } from './thumbBox';
import { isOpenTile } from './tiles';

export interface CardRow {
	id: string;
	/** 1-based place in the list (the list order printing uses). */
	position: number;
	/** Null: "No name yet". */
	name: string | null;
	/** Tags joined, else the description; empty when it has neither. */
	sub: string;
	photoId: string | null;
	/** The part of the photo that shows the card's thing, for its thumbnail only. */
	photoBox: ThumbBox | null;
	/** The card's tag number, null: "no tag". */
	number: string | null;
	/** Who loses the tag on Submit all (Move tag here), by name. */
	moveFrom: string | null;
	/** The card's own path when its location differs from the shelf, else null (a pin). */
	pin: string | null;
	/** What stops the card (#171): a red border, and for No name a field on the card. */
	blockers: BlockerKind[];
	/** The AI's description: the name field's placeholder. */
	placeholder: string;
	/** Submit all made the card's item (#171). */
	added: boolean;
	/** "Couldn't add: reason" after a failed try. */
	error: string | null;
	/** "1 of 3 photos didn't upload" while photos are owed. */
	photoIssue: string | null;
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
			// The box belongs to the shelf photo, not to a crop the person made of it.
			photoBox: card.crop ? null : (card.thumbBox ?? null),
			number: fields.assetTag.value.trim() || null,
			moveFrom: card.form.moveFrom?.name ?? null,
			pin:
				location && location.id !== record.location ? (pathOf(location.id) ?? location.path) : null,
			blockers: cardBlockers(card),
			placeholder: fields.description.value.trim() || 'Name it',
			added: !!card.submit?.item,
			error: card.submit?.item ? null : (card.submit?.error ?? null),
			photoIssue: photoIssueText(card),
		};
	});
}

/** A tile without items as Review's list shows it. */
export interface OpenTileRow {
	tileId: string;
	/** The tile's place on Capture (1-based): "Tile 4". */
	position: number;
	kind: 'failed' | 'empty' | 'unread';
	/** "Tile 4 couldn't be read". */
	title: string;
	/** Why it couldn't be read, when that is known. */
	reason: string | null;
	photoId: string | null;
}

const OPEN_TILE_TITLES: Record<OpenTileRow['kind'], (position: number) => string> = {
	failed: (n) => `Tile ${n} couldn't be read`,
	empty: (n) => `Tile ${n}: nothing found`,
	unread: (n) => `Tile ${n} hasn't been read yet`,
};

/** Tiles that gave no items (failed, nothing found, never read), in tile order. */
export function openTileRows(record: ShelfSessionRecord): OpenTileRow[] {
	return record.tiles.flatMap((tile, i) => {
		if (!isOpenTile(tile)) return [];
		const position = i + 1;
		const kind = tile.outcome ?? 'unread';
		return {
			tileId: tile.id,
			position,
			kind,
			title: OPEN_TILE_TITLES[kind](position),
			reason: tile.reason ?? null,
			photoId: tile.photoIds[0] ?? null,
		};
	});
}

/** A tag number as the card sets it: "001-281" is `001` over `281`. */
export function splitNumber(number: string): { head: string; tail: string } {
	const at = number.indexOf('-');
	return at < 0
		? { head: '', tail: number }
		: { head: number.slice(0, at), tail: number.slice(at + 1) };
}

export function itemsHeading(count: number): string {
	if (count === 0) return 'No items yet';
	return `${count} ${count === 1 ? 'item' : 'items'}`;
}
