/**
 * Cards from the AI's answer (spec #46, #170): one detected item becomes one `ShelfCardRecord`.
 * The card's form is a real `QuickAddForm` filled by Quick-add's own rules and then stored as
 * its plain `FormSnapshot`, so chips, pills and "+ Tag" offers come out exactly as in Quick-add.
 *
 * Order of filling: the AI first (it saw the lookup as context), then the barcode lookup's
 * title, brand, model and description for what is still empty (a different value becomes a
 * Lookup pill), then the tile's spare tag and barcode. AI Tags: only existing Tags fill (AI
 * chip), the rest are "+ Tag" offers; the default Tag from field preferences is added last.
 */
import type { BarcodeLookup } from '$lib/api/barcode';
import type { ShelfCardRecord, ShelfTileRecord } from '$lib/services/shelfSessionStore';
import type { DetectedItem } from '$lib/types';
import type { TagLike } from '$lib/utils/tagMatch';
import { QuickAddForm, type FieldName } from '$lib/workflows/quickAddForm.svelte';

export interface CardContext {
	tile: ShelfTileRecord;
	/** The shelf the cards go to. */
	location: { id: string; path: string };
	/** The tile barcode's lookup, when there was one (a hit also went to the AI as context). */
	lookup: BarcodeLookup | null;
	/** The Tags that exist in Homebox. */
	knownTags: readonly TagLike[];
	/** The default Tag of the field preferences, if it exists. */
	defaultTag: TagLike | null;
}

export type DetectedWithTags = DetectedItem & { suggested_tags?: string[] | null };

/** The answer's text fields, in the order they are applied (as Quick-add's AI does). */
export function answerFields(item: DetectedItem): [FieldName, string][] {
	const price = item.purchase_price;
	return [
		['name', item.name ?? ''],
		['description', item.description ?? ''],
		['quantity', item.quantity != null ? String(item.quantity) : ''],
		['manufacturer', item.manufacturer ?? ''],
		['model', item.model_number ?? ''],
		['serial', item.serial_number ?? ''],
		['price', price != null && price > 0 ? String(price) : ''],
		['purchasedFrom', item.purchase_from ?? ''],
		['notes', item.notes ?? ''],
	];
}

export function buildCard(
	item: DetectedWithTags,
	{ tile, location, lookup, knownTags, defaultTag }: CardContext,
	photoIds: readonly string[] = tile.photoIds
): ShelfCardRecord {
	const form = new QuickAddForm();
	form.setLocation(location, null);
	for (const [name, value] of answerFields(item)) form.fill(name, value, 'ai');
	const tagNames = [
		...(item.tag_ids ?? []).flatMap((id) => knownTags.find((t) => t.id === id)?.name ?? []),
		...(item.suggested_tags ?? []),
	];
	form.offerAiTags(tagNames, knownTags);
	if (defaultTag && !form.tags.some((t) => t.id === defaultTag.id)) {
		form.setTags([...form.tags, defaultTag]);
	}
	if (tile.barcode) form.set('barcode', tile.barcode, 'scan');
	if (lookup) form.applyLookup(lookup);
	if (tile.number) form.set('assetTag', tile.number, null);
	if (tile.moveFrom) form.setMoveFrom(tile.moveFrom);
	const customFields = Object.fromEntries(
		Object.entries(item.custom_fields ?? {}).filter(([, v]) => v && v.trim())
	);
	return {
		id: crypto.randomUUID(),
		tileId: tile.id,
		form: form.snapshot(),
		photoIds: [...photoIds],
		...(Object.keys(customFields).length > 0 ? { customFields } : {}),
	};
}

/**
 * The cards of one tile's answer. One thing: at most one card carrying all the tile's photos
 * and its spare tag. Several things: a card per item, each with the tile's one photo and no tag
 * (a number belongs to a one-thing tile).
 */
export function buildCards(
	items: readonly DetectedWithTags[],
	ctx: CardContext
): ShelfCardRecord[] {
	if (ctx.tile.kind === 'one') return items.slice(0, 1).map((item) => buildCard(item, ctx));
	return items.map((item) =>
		buildCard(item, { ...ctx, tile: { ...ctx.tile, number: null, barcode: null, moveFrom: null } })
	);
}
