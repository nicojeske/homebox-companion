/** The location page's words (spec #43, ticket #123). */
import { isTagged } from '$lib/utils/assetId';
import type { LocationPage } from '$lib/api/locations';

export interface CountPart {
	kind: 'items' | 'lent' | 'gone' | 'toFix';
	text: string;
}

/** The counts as parts, zero counts left out: "38 items", "2 lent out", "1 gone". */
export function countParts(counts: LocationPage['counts']): CountPart[] {
	const parts: CountPart[] = [];
	if (counts.items > 0)
		parts.push({ kind: 'items', text: `${counts.items} ${counts.items === 1 ? 'item' : 'items'}` });
	if (counts.lent > 0) parts.push({ kind: 'lent', text: `${counts.lent} lent out` });
	if (counts.gone > 0) parts.push({ kind: 'gone', text: `${counts.gone} gone` });
	if (counts.toFix > 0) parts.push({ kind: 'toFix', text: `${counts.toFix} to fix` });
	return parts;
}

/** "38 items · 2 lent out · 1 gone": a typed line, zero counts left out; "empty" when all are zero. */
export function countsLine(counts: LocationPage['counts']): string {
	const parts = countParts(counts);
	return parts.length > 0 ? parts.map((p) => p.text).join(' · ') : 'empty';
}

/** What a grid cell prints under the name: the asset ID when it is a tag number, else "no tag". */
export function tagLabel(assetId: string | null): string {
	return assetId && isTagged(assetId) ? assetId : 'no tag';
}
