/**
 * What a scanned code means to the Move task (spec #44): a location (a location tag, label or
 * asset ID) sets the Destination; an item (asset ID or entity label) is filed under it. Anything
 * else is turned down (`notForTask`), so the router warns with **Open**: a spare asset tag in the
 * task's own words, every other code with the router's usual warning (`null`).
 */

import type { AssetHolders, EntityHolder } from '$lib/api/entities';
import type { ScannedCode } from '$lib/utils/scanCode';
import { missingEntityMessage, resolveEntityCode } from './entityCode';
import { classifyEmptyAssetId } from './rule';

export type MoveCode =
	| { kind: 'location'; locationId: string }
	| { kind: 'item'; itemId: string; name: string; photoId: string | null }
	/** `notForTask`: the warning in the task's words, or null for the router's usual one. */
	| { notForTask: string | null };

export interface MoveCodeLookups {
	get(id: string): Promise<EntityHolder>;
	holdersOf(assetId: string): Promise<AssetHolders>;
	/** The Next tag number, or null while unset. */
	nextTag(): Promise<number | null>;
}

export async function classifyMoveCode(
	code: ScannedCode,
	lookups: MoveCodeLookups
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
			if (holders.length === 0) {
				const kind = classifyEmptyAssetId(code.assetId, await lookups.nextTag());
				if (kind === 'spare') {
					return {
						notForTask: `That's a spare asset tag (${code.assetId}): not used while moving`,
					};
				}
			}
			return { notForTask: null };
		}
		case 'entity': {
			const found = await resolveEntityCode(code.entityId, lookups.get);
			if (found.kind === 'location') return { kind: 'location', locationId: found.locationId };
			if (found.kind === 'item') {
				return { kind: 'item', itemId: found.itemId, name: found.name, photoId: null };
			}
			return { notForTask: missingEntityMessage(code.entityId) };
		}
		default:
			return { notForTask: null };
	}
}
