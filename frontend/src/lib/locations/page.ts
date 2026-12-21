/** The location page's words (spec #43, ticket #123). */
import { isTagged } from '$lib/utils/assetId';
import type { LocationPage } from '$lib/api/locations';

/** "38 items · 2 lent out · 1 gone": a typed line, zero counts left out; "empty" when all are zero. */
export function countsLine(counts: LocationPage['counts']): string {
	const parts: string[] = [];
	if (counts.items > 0) parts.push(`${counts.items} ${counts.items === 1 ? 'item' : 'items'}`);
	if (counts.lent > 0) parts.push(`${counts.lent} lent out`);
	if (counts.gone > 0) parts.push(`${counts.gone} gone`);
	return parts.length > 0 ? parts.join(' · ') : 'empty';
}

/** What a grid cell prints under the name: the asset ID when it is a tag number, else "no tag". */
export function tagLabel(assetId: string | null): string {
	return assetId && isTagged(assetId) ? assetId : 'no tag';
}
