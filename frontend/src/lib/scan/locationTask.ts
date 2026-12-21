/**
 * What a scanned code means to a task that takes a location (spec #40, Move): a location tag
 * names its location; an entity label (`/item/{uuid}`) is looked up and must be a location; an
 * asset ID counts when one location holds it, as the scan rule reads it outside a task. Anything
 * else is turned down (`notForTask`), so the router warns with **Open**.
 */

import type { AssetHolders, EntityHolder } from '$lib/api/entities';
import type { ScannedCode } from '$lib/utils/scanCode';
import { missingEntityMessage, resolveEntityCode } from './entityCode';

/** `notForTask`: the warning in the task's words, or null for the router's usual one. */
export type LocationFromCode = { locationId: string } | { notForTask: string | null };

export interface LocationLookups {
	get(id: string): Promise<EntityHolder>;
	holdersOf(assetId: string): Promise<AssetHolders>;
}

export async function locationFromCode(
	code: ScannedCode,
	lookups: LocationLookups
): Promise<LocationFromCode> {
	switch (code.kind) {
		case 'location':
			return { locationId: code.locationId };
		case 'asset': {
			const { holders } = await lookups.holdersOf(code.assetId);
			const [only] = holders;
			return holders.length === 1 && only.isLocation
				? { locationId: only.id }
				: { notForTask: null };
		}
		case 'entity': {
			const found = await resolveEntityCode(code.entityId, lookups.get);
			if (found.kind === 'location') return { locationId: found.locationId };
			if (found.kind === 'item') return { notForTask: `${found.name} is an item, not a location` };
			return { notForTask: missingEntityMessage(code.entityId) };
		}
		default:
			return { notForTask: null };
	}
}
