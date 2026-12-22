/**
 * What a scanned code means to the Move task (spec #44, #192): a location (a location tag, label
 * or asset ID) sets the Destination; an item (asset ID, entity label, or a product barcode on one
 * item) is filed under it; a barcode on several items asks which. Gone items don't count for a
 * barcode. Anything else is turned down (`notForTask`), so the router warns with **Open**: a tag
 * number or barcode in the task's own words, every other code with the router's usual warning
 * (`null`).
 */

import type { BarcodeMatch, BarcodeMatches } from '$lib/api/barcode';
import type { AssetHolders, EntityHolder } from '$lib/api/entities';
import { rowItemOf } from '$lib/components/items/itemRow';
import type { ScannedCode } from '$lib/utils/scanCode';
import { missingEntityMessage, resolveEntityCode } from './entityCode';
import { classifyEmptyAssetId, unprintedTagMessage } from './rule';

export type MoveCode =
	| { kind: 'location'; locationId: string }
	| { kind: 'item'; itemId: string; name: string; photoId: string | null }
	/** A product barcode on several items. */
	| { kind: 'choose'; items: BarcodeMatch[] }
	/** `notForTask`: the warning in the task's words, or null for the router's usual one. */
	| { notForTask: string | null };

/** Shared with the Room walk, which takes no barcodes. */
export interface MoveCodeLookups {
	get(id: string): Promise<EntityHolder>;
	holdersOf(assetId: string): Promise<AssetHolders>;
	/** The Next tag number, or null while unset. */
	nextTag(): Promise<number | null>;
}

export interface MoveTaskLookups extends MoveCodeLookups {
	/** Every item carrying the barcode, gone ones included. */
	barcodeItems(code: string): Promise<BarcodeMatches>;
}

export async function classifyMoveCode(
	code: ScannedCode,
	lookups: MoveTaskLookups
): Promise<MoveCode> {
	switch (code.kind) {
		case 'location':
			return { kind: 'location', locationId: code.locationId };
		case 'asset': {
			const { holders } = await lookups.holdersOf(code.assetId);
			if (holders.length === 1) {
				const [only] = holders;
				return only.isLocation
					? { kind: 'location', locationId: only.id }
					: { kind: 'item', itemId: only.id, name: only.name, photoId: only.thumbnailId };
			}
			if (holders.length > 1) return { notForTask: `${code.assetId} is on several items` };
			return classifyEmptyAssetId(code.assetId, await lookups.nextTag()) === 'unprinted'
				? { notForTask: unprintedTagMessage(code.assetId) }
				: { notForTask: `${code.assetId} isn't on any item` };
		}
		case 'entity': {
			const found = await resolveEntityCode(code.entityId, lookups.get);
			if (found.kind === 'location') return { kind: 'location', locationId: found.locationId };
			if (found.kind === 'item') {
				return { kind: 'item', itemId: found.itemId, name: found.name, photoId: null };
			}
			return { notForTask: missingEntityMessage(code.entityId) };
		}
		case 'barcode': {
			const { items } = await lookups.barcodeItems(code.gtin);
			const here = items.filter((m) => rowItemOf(m).state.status !== 'gone');
			if (here.length === 0) return { notForTask: 'No item has this barcode' };
			if (here.length > 1) return { kind: 'choose', items: here };
			const [only] = here;
			return { kind: 'item', itemId: only.id, name: only.name, photoId: only.thumbnailId };
		}
		default:
			return { notForTask: null };
	}
}
