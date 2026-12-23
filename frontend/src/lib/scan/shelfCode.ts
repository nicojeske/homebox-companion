/**
 * What a scanned code means on the shelf scan's Capture and Review steps (spec #46): a location
 * (changes the shelf's or the marked card's location), a spare asset tag (the marked tile's or
 * card's number), a tag held by an item (blocked, Move tag here), a tag held by another tile or
 * card of this session (Move here, checked first and without a server call), a refusal in
 * Scanning everywhere's wording, or a product barcode. Review (#175) reuses this with its own
 * `heldInSession`.
 */
import type { AssetHolders, EntityHolder, HolderRef } from '$lib/api/entities';
import { ZONE_REFUSAL, assetIdNumber } from '$lib/utils/assetId';
import type { ScannedCode } from '$lib/utils/scanCode';
import { locationFromCode } from './locationTask';
import { classifyEmptyAssetId, unprintedTagMessage } from './rule';

export type ShelfCode =
	| { kind: 'location'; locationId: string }
	| { kind: 'spare'; assetId: string }
	| { kind: 'held'; assetId: string; holder: HolderRef }
	/** Another tile or card of this session holds it; `holderId` is that tile's or card's id. */
	| { kind: 'heldInSession'; assetId: string; holderId: string }
	| { kind: 'refused'; assetId: string; message: string }
	| { kind: 'barcode'; gtin: string }
	/** The router's warning with Open: the message, or null for its usual one. */
	| { notForTask: string | null };

export interface ShelfCodeLookups {
	get(id: string): Promise<EntityHolder>;
	holdersOf(assetId: string): Promise<AssetHolders>;
	/** The Next tag number, null while unset or unreadable. */
	nextTag(): Promise<number | null>;
	/** The id of the tile or card of this session that holds the number (not the marked one). */
	heldInSession(assetId: string): string | null;
}

export async function classifyShelfCode(
	code: ScannedCode,
	lookups: ShelfCodeLookups
): Promise<ShelfCode> {
	switch (code.kind) {
		case 'barcode':
			return { kind: 'barcode', gtin: code.gtin };
		case 'location':
		case 'entity': {
			const found = await locationFromCode(code, lookups);
			return 'locationId' in found
				? { kind: 'location', locationId: found.locationId }
				: { notForTask: found.notForTask };
		}
		case 'asset':
			return classifyAsset(code.assetId, lookups);
		default:
			return { notForTask: null };
	}
}

async function classifyAsset(assetId: string, lookups: ShelfCodeLookups): Promise<ShelfCode> {
	const holderId = lookups.heldInSession(assetId);
	if (holderId) return { kind: 'heldInSession', assetId, holderId };

	let holders: EntityHolder[] = [];
	try {
		holders = (await lookups.holdersOf(assetId)).holders;
	} catch {
		// The server keeps its own refusals: an unreachable lookup never blocks a tag.
	}
	const n = assetIdNumber(assetId);
	const [first] = holders;
	if (first) {
		// A tag held by a location names that location, like a location code.
		if (holders.length === 1 && first.isLocation) return { kind: 'location', locationId: first.id };
		if (n >= 999_000) return { kind: 'refused', assetId, message: ZONE_REFUSAL };
		return {
			kind: 'held',
			assetId,
			holder: { id: first.id, name: first.name, isLocation: first.isLocation },
		};
	}
	if (n >= 999_000) {
		return {
			kind: 'refused',
			assetId,
			message: `${assetId} is an automatic asset ID on nothing`,
		};
	}
	let nextTag: number | null = null;
	try {
		nextTag = await lookups.nextTag();
	} catch {
		// unset: not blocking
	}
	if (classifyEmptyAssetId(assetId, nextTag) === 'unprinted') {
		return { kind: 'refused', assetId, message: unprintedTagMessage(assetId) };
	}
	return { kind: 'spare', assetId };
}
