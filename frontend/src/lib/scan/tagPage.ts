/**
 * What `/tag/[assetId]` shows for an asset ID, decided from its holders and the Next tag number.
 * Pure; the page loads the holders and the printer settings and draws the view.
 */

import type { EntityHolder } from '$lib/api/entities';
import { assetIdNumber, formatAssetId } from '$lib/utils/assetId';
import { classifyEmptyAssetId } from './rule';

export type TagPageView =
	/** Two or more things carry the asset ID (a Data-quality problem: a shared Asset ID). */
	| { view: 'shared'; assetId: string; holders: EntityHolder[] }
	/** A printed tag number that nothing holds yet: the spare asset tag page. */
	| { view: 'spare'; assetId: string }
	/** One thing carries it: its own page opens instead. */
	| { view: 'holder'; holder: EntityHolder }
	/** On nothing and not a spare tag: `why` says what the number is. */
	| {
			view: 'not-a-tag';
			assetId: string;
			why: string;
			/** It may be a real tag the Next tag number does not cover: link the Printer settings. */
			checkPrinter?: boolean;
	  };

export function tagPageView(
	assetId: string,
	holders: EntityHolder[],
	nextTag: number | null
): TagPageView {
	if (holders.length === 1) return { view: 'holder', holder: holders[0] };
	if (holders.length > 1) return { view: 'shared', assetId, holders };
	switch (classifyEmptyAssetId(assetId, nextTag)) {
		case 'spare':
			return { view: 'spare', assetId };
		case 'automatic':
			return { view: 'not-a-tag', assetId, why: `${assetId} is an automatic asset ID on nothing.` };
		case 'unprinted':
			// `unprinted` is only said with a known Next tag number.
			return {
				view: 'not-a-tag',
				assetId,
				why: `No tag ${assetId} has been printed; the next one is ${formatAssetId(nextTag!)}.`,
				checkPrinter: true,
			};
		case 'unknown':
			// 000-000 is no tag whatever the Next tag number says.
			return nextTag !== null || assetIdNumber(assetId) < 1
				? { view: 'not-a-tag', assetId, why: `${assetId} is not a tag number.` }
				: {
						view: 'not-a-tag',
						assetId,
						why: `Nothing carries ${assetId}, and the Next tag number is not set or can't be read, so there is no telling whether the tag was printed.`,
						checkPrinter: true,
					};
	}
}

/** The location path of a holder as one line ("Garage › Shelf 2"); empty at the top. */
export function pathLine(holder: EntityHolder): string {
	return holder.path.map((p) => p.name).join(' › ');
}
