/**
 * What a scanned code means on the shelf scan's Location step (spec #46): a location code (tag,
 * entity label or an asset ID one location holds) picks it; a spare asset tag, an asset ID held
 * by an item and a product barcode belong to later steps and get a toast.
 */
import type { AssetHolders, EntityHolder } from '$lib/api/entities';
import type { ScannedCode } from '$lib/utils/scanCode';
import { locationFromCode } from './locationTask';

export type LocationStepCode =
	| { locationId: string }
	/** A toast in the step's words, no Open. */
	| { toast: string }
	/** The router's warning with Open: the message, or null for its usual one. */
	| { notForTask: string | null };

export interface LocationStepLookups {
	get(id: string): Promise<EntityHolder>;
	holdersOf(assetId: string): Promise<AssetHolders>;
}

export async function classifyLocationStepCode(
	code: ScannedCode,
	lookups: LocationStepLookups
): Promise<LocationStepCode> {
	if (code.kind === 'barcode') {
		return { toast: 'Pick a location first: product barcodes go on items in Capture and Review' };
	}
	if (code.kind === 'asset') {
		const { holders } = await lookups.holdersOf(code.assetId);
		const [only] = holders;
		if (holders.length === 0) {
			return { toast: 'Pick a location first: asset tags go on items in Capture and Review' };
		}
		if (holders.length === 1 && only.isLocation) return { locationId: only.id };
		const name = holders.length === 1 ? only.name : `${holders.length} things`;
		return { notForTask: `${code.assetId} is on ${name}. Pick a location first` };
	}
	return locationFromCode(code, lookups);
}
