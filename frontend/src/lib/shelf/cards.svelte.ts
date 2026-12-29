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
import type { ShelfCardRecord, ShelfPlace, ShelfTileRecord } from '$lib/services/shelfSessionStore';
import type { DetectedItem } from '$lib/types';
import type { TagLike } from '$lib/utils/tagMatch';
import { aiTagNames, answerFields, filledCustomFields } from '$lib/workflows/quickAddAi.svelte';
import { QuickAddForm } from '$lib/workflows/quickAddForm.svelte';
import { plausibleBox } from './thumbBox';

export interface CardContext {
	tile: ShelfTileRecord;
	/** The shelf the cards go to. */
	location: ShelfPlace;
	/** The tile barcode's lookup, when there was one (a hit also went to the AI as context). */
	lookup: BarcodeLookup | null;
	/** The Tags that exist in Homebox. */
	knownTags: readonly TagLike[];
	/** The default Tag of the field preferences, if it exists. */
	defaultTag: TagLike | null;
}

export type DetectedWithTags = DetectedItem & {
	suggested_tags?: string[] | null;
	/** Several things on one photo: where this one is (`[left, top, right, bottom]`, 0 to 1). */
	box?: number[] | null;
};

export function buildCard(
	item: DetectedWithTags,
	{ tile, location, lookup, knownTags, defaultTag }: CardContext,
	photoIds: readonly string[] = tile.photoIds
): ShelfCardRecord {
	const form = new QuickAddForm();
	form.setLocation(location, null);
	for (const [name, value] of answerFields(item)) form.fill(name, value, 'ai');
	form.offerAiTags(aiTagNames(item, knownTags), knownTags);
	if (defaultTag && !form.tags.some((t) => t.id === defaultTag.id)) {
		form.setTags([...form.tags, defaultTag]);
	}
	if (tile.barcode) form.set('barcode', tile.barcode, 'scan');
	if (lookup) form.applyLookup(lookup);
	if (tile.number) form.set('assetTag', tile.number, null);
	if (tile.moveFrom) form.setMoveFrom(tile.moveFrom);
	const customFields = filledCustomFields(item);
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
	return items.map((item) => {
		const card = buildCard(item, {
			...ctx,
			tile: { ...ctx.tile, number: null, barcode: null, moveFrom: null },
		});
		const thumbBox = plausibleBox(item.box);
		return thumbBox ? { ...card, thumbBox } : card;
	});
}

/**
 * Add by hand on a tile that gave no items: one card without a name, with the tile's photos, tag
 * and barcode. It needs a look (No name) like any other nameless card.
 */
export function buildHandCard(ctx: Omit<CardContext, 'lookup'>): ShelfCardRecord {
	const nothing = { name: '', quantity: 1 } as DetectedWithTags;
	return buildCards([nothing], { ...ctx, lookup: null })[0];
}
