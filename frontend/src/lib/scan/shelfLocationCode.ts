/**
 * What a scanned code means on the shelf scan's Location step (spec #46): a location code (tag,
 * entity label or an asset ID one location holds) picks it; a spare asset tag, an asset ID held
 * by an item, a refused tag and a product barcode belong to later steps and get a toast.
 */
import type { AssetHolders, EntityHolder } from '$lib/api/entities';
import type { ScannedCode } from '$lib/utils/scanCode';
import { locationFromCode } from './locationTask';
import { classifyShelfCode } from './shelfCode';

export type LocationStepCode =
	| { locationId: string }
	/** A toast in the step's words, no Open. */
	| { toast: string }
	/** The router's warning with Open: the message, or null for its usual one. */
	| { notForTask: string | null };

export interface LocationStepLookups {
	get(id: string): Promise<EntityHolder>;
	holdersOf(assetId: string): Promise<AssetHolders>;
	/** The Next tag number (for "no tag has been printed"); without it that refusal is skipped. */
	nextTag?(): Promise<number | null>;
}

export async function classifyLocationStepCode(
	code: ScannedCode,
	lookups: LocationStepLookups
): Promise<LocationStepCode> {
	if (code.kind === 'barcode') {
		return { toast: 'Pick a location first: product barcodes go on items in Capture and Review' };
	}
	if (code.kind === 'asset') {
		// The Capture and Review classifier decides, so the refusals read the same everywhere.
		const found = await classifyShelfCode(code, {
			...lookups,
			nextTag: lookups.nextTag ?? (async () => null),
			heldInSession: () => null,
		});
		if ('notForTask' in found) return found;
		switch (found.kind) {
			case 'location':
				return { locationId: found.locationId };
			case 'held':
				return { toast: `${found.assetId} is on ${found.holder.name}. Pick a location first` };
			case 'refused':
				return { toast: found.message };
			default:
				return { toast: 'Pick a location first: asset tags go on items in Capture and Review' };
		}
	}
	return locationFromCode(code, lookups);
}
