/**
 * Items whose names resemble a looked-up product title (spec #39, barcode page). Product
 * titles from UPCitemdb are long ("Stabilo Point 88 Fineliner Marker Pen 0.4mm 88/57 Azure 5
 * Pieces") while item names are short ("Stabilo Point 88 Fineliner pens"), so Homebox's search
 * is asked for each significant word of the title, and the results are ranked by how many of
 * those words each name shares.
 */

/** Pack, quantity and filler words that say nothing about what the product is. */
const NOISE = new Set([
	'and',
	'for',
	'with',
	'the',
	'pack',
	'packs',
	'piece',
	'pieces',
	'pcs',
	'set',
	'count',
	'per',
	'new',
	'inch',
	'size',
]);

/** Search calls per title at most (the first words name the product best). */
const MAX_WORDS = 5;

function words(text: string): string[] {
	return text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
}

/**
 * The words of a product title worth matching item names against, in title order: 3+
 * characters, not starting with a digit (sizes, counts, model numbers), not the brand and not
 * pack or quantity words.
 */
export function significantWords(title: string, brand: string | null | undefined): string[] {
	const brandWords = new Set(brand ? words(brand) : []);
	const kept = words(title).filter(
		(w) => w.length >= 3 && !/^\d/.test(w) && !brandWords.has(w) && !NOISE.has(w)
	);
	return [...new Set(kept)];
}

/** How many of `terms` a name contains (case-insensitive; "pens" contains "pen"). */
export function overlap(name: string, terms: readonly string[]): number {
	const lower = name.toLowerCase();
	return terms.filter((t) => lower.includes(t)).length;
}

/** Names sharing most terms first, names sharing none dropped; ties keep their order. */
export function rankByOverlap<T extends { name: string }>(
	items: readonly T[],
	terms: readonly string[]
): T[] {
	return items
		.map((item, index) => ({ item, index, score: overlap(item.name, terms) }))
		.filter((entry) => entry.score > 0)
		.sort((a, b) => b.score - a.score || a.index - b.index)
		.map((entry) => entry.item);
}

/**
 * Search Homebox for each significant word of the title (at most five), merge the results and
 * rank them by shared words. Empty without significant words, with no search made.
 */
export async function findSimilarItems<T extends { id: string; name: string }>(
	title: string,
	brand: string | null | undefined,
	search: (query: string) => Promise<readonly T[]>,
	limit = 8
): Promise<T[]> {
	const terms = significantWords(title, brand).slice(0, MAX_WORDS);
	if (terms.length === 0) return [];
	const results = await Promise.all(terms.map((term) => search(term)));
	const byId = new Map<string, T>();
	for (const item of results.flat()) if (!byId.has(item.id)) byId.set(item.id, item);
	return rankByOverlap([...byId.values()], terms).slice(0, limit);
}
