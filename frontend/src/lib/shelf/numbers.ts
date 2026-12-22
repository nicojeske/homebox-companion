/**
 * Who in the shelf session holds a tag number (spec #46, #192), for both steps: a tile that still
 * waits to be read, a card, or an "already have it" entry whose tag goes on the item it updates.
 * A read tile holds nothing: its number went on its card and only the card counts from then on.
 * Taking a number off its holder returns the Undo that gives it back, if nothing else has it by then.
 */
import type {
	ShelfCardRecord,
	ShelfSessionRecord,
	ShelfTileRecord,
} from '$lib/services/shelfSessionStore';

/** A tile that gave no items yet: never read, the read failed, or it found nothing. */
export function isOpenTile(tile: ShelfTileRecord): boolean {
	return !!tile.outcome || !tile.analysed;
}

/** The id of the tile, card or left-out entry that holds the number. */
export function numberHolder(record: ShelfSessionRecord, number: string): string | null {
	const holds = (card: ShelfCardRecord) => card.form.fields.assetTag?.value.trim() === number;
	return (
		record.tiles.find((t) => isOpenTile(t) && t.number === number)?.id ??
		record.cards.find(holds)?.id ??
		record.leftOut.find((e) => holds(e.card))?.id ??
		null
	);
}

/** The number a tile shows, with Move tag here: a read one-thing tile shows what its card has now. */
export function tileTag(
	record: ShelfSessionRecord,
	tile: ShelfTileRecord
): Pick<ShelfTileRecord, 'number' | 'moveFrom'> {
	if (isOpenTile(tile)) return tile;
	const form =
		tile.kind === 'one' ? record.cards.find((c) => c.tileId === tile.id)?.form : undefined;
	return { number: form?.fields.assetTag?.value.trim() || null, moveFrom: form?.moveFrom };
}

/** Its item exists: Homebox knows the number now, and says who has it. */
export function isAdded(record: ShelfSessionRecord, cardId: string): boolean {
	const card =
		record.cards.find((c) => c.id === cardId) ?? record.leftOut.find((e) => e.id === cardId)?.card;
	return !!card?.submit?.item;
}

/** "tile 4", "card 4", as a scan names the holder. */
export function placeOf(record: ShelfSessionRecord, id: string): string {
	const tile = record.tiles.findIndex((t) => t.id === id);
	if (tile >= 0) return `tile ${tile + 1}`;
	const card = record.cards.findIndex((c) => c.id === id);
	if (card >= 0) return `card ${card + 1}`;
	const reason = record.leftOut.find((e) => e.id === id)?.reason;
	return reason?.kind === 'have'
		? `a left out card (it goes on ${reason.itemName})`
		: 'a left out card';
}

export type GiveBack = (record: ShelfSessionRecord) => void;

/** Remembers the number a tile or card holds: the returned function puts it back there. */
export function rememberNumber(record: ShelfSessionRecord, id: string): GiveBack {
	const tile = record.tiles.find((t) => t.id === id);
	if (tile) {
		const { number, moveFrom } = tile;
		return (r) => {
			const now = r.tiles.find((t) => t.id === id);
			if (!number || !now || !isOpenTile(now) || now.number || numberHolder(r, number)) return;
			now.number = number;
			now.moveFrom = moveFrom ?? null;
		};
	}
	const form = record.cards.find((c) => c.id === id)?.form;
	const tag = form?.fields.assetTag;
	const number = tag?.value.trim();
	if (!form || !tag || !number) return () => {};
	const saved = { ...tag, pills: [...tag.pills] };
	const moveFrom = form.moveFrom ? { ...form.moveFrom } : null;
	return (r) => {
		const now = r.cards.find((c) => c.id === id);
		if (!now || now.submit?.item || now.form.fields.assetTag.value.trim()) return;
		if (numberHolder(r, number)) return;
		now.form.fields.assetTag = saved;
		now.form.moveFrom = moveFrom;
	};
}

/**
 * Takes the number off its tile or card. Returns the item it was going to move from (Move tag
 * here), which goes along with the number.
 */
export function clearNumber(record: ShelfSessionRecord, id: string): ShelfTileRecord['moveFrom'] {
	const tile = record.tiles.find((t) => t.id === id);
	if (tile) {
		const { moveFrom } = tile;
		tile.number = null;
		tile.moveFrom = null;
		return moveFrom ?? null;
	}
	const form = record.cards.find((c) => c.id === id)?.form;
	if (!form) return null;
	const { moveFrom } = form;
	form.fields.assetTag = { value: '', source: null, pills: [] };
	form.moveFrom = null;
	return moveFrom ?? null;
}
