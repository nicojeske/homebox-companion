/**
 * What a scanned code means to the Room walk (spec #45): an item (asset ID or entity label) with
 * the Room it is in, a location (the target of a move out of a catch-all), or a spare asset tag.
 * Anything else (a product barcode included) is turned down in the walk's words, so the router
 * warns with **Open**.
 */

import type { EntityHolder } from '$lib/api/entities';
import type { ScannedCode } from '$lib/utils/scanCode';
import { missingEntityMessage, resolveEntityCode } from './entityCode';
import type { MoveCodeLookups } from './moveCode';
import { classifyEmptyAssetId } from './rule';
import { foreignCodeMessage } from './task';

export type WalkCode =
	| { kind: 'location'; locationId: string }
	/** `roomId`: the top-level location the item is in; null when it could not be read. */
	| { kind: 'item'; itemId: string; name: string; roomId: string | null; assetId?: string }
	| { kind: 'spare'; assetId: string }
	| { notForTask: string | null };

const roomOf = (holder: EntityHolder): string | null => holder.path[0]?.id ?? null;

const foreign = (code: ScannedCode, raw: string): WalkCode => ({
	notForTask: foreignCodeMessage(code, raw, 'walking a room'),
});

export async function classifyWalkCode(
	code: ScannedCode,
	lookups: MoveCodeLookups,
	raw: string
): Promise<WalkCode> {
	switch (code.kind) {
		case 'location':
			return { kind: 'location', locationId: code.locationId };
		case 'asset': {
			const { holders } = await lookups.holdersOf(code.assetId);
			if (holders.length === 1) {
				const [only] = holders;
				return only.isLocation
					? { kind: 'location', locationId: only.id }
					: {
							kind: 'item',
							itemId: only.id,
							name: only.name,
							roomId: roomOf(only),
							assetId: code.assetId,
						};
			}
			if (
				holders.length === 0 &&
				classifyEmptyAssetId(code.assetId, await lookups.nextTag()) === 'spare'
			) {
				return { kind: 'spare', assetId: code.assetId };
			}
			return foreign(code, raw);
		}
		case 'entity': {
			const found = await resolveEntityCode(code.entityId, lookups.get);
			if (found.kind === 'missing') return { notForTask: missingEntityMessage(code.entityId) };
			if (found.kind === 'location') return { kind: 'location', locationId: found.locationId };
			const holder = await lookups.get(code.entityId);
			return { kind: 'item', itemId: found.itemId, name: found.name, roomId: roomOf(holder) };
		}
		default:
			return foreign(code, raw);
	}
}
