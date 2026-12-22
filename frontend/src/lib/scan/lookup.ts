/**
 * The scan router's lookup: what a resolved code is in Homebox, as the scan rule
 * (`rule.ts`) needs it. Asset IDs ask for every holder (archived items included);
 * location and entity URLs ask for the entity, with an unknown ID as `null`.
 */

import { ApiError } from '$lib/api/client';
import { barcode } from '$lib/api/barcode';
import { entities, type EntityHolder } from '$lib/api/entities';
import type { ScannedCode } from '$lib/utils/scanCode';
import { printerSettings } from '$lib/workflows/printerSettings.svelte';
import type { ScanLookup } from './rule';

/**
 * The Next tag number read fresh, or null while unset or when the printer settings cannot be
 * read. Every scan that may refuse a tag as never printed reads it here.
 */
export function readNextTag(): Promise<number | null> {
	return printerSettings.readNextTag();
}

async function findEntity(id: string): Promise<EntityHolder | null> {
	try {
		return await entities.get(id);
	} catch (err) {
		if (err instanceof ApiError && err.status === 404) return null;
		throw err;
	}
}

export async function lookupScan(code: ScannedCode, raw: string): Promise<ScanLookup> {
	switch (code.kind) {
		case 'asset': {
			const { holders } = await entities.holdersOf(code.assetId);
			// Only a number nobody holds needs the Next tag number (spare, or never printed).
			const nextTag = holders.length === 0 ? await readNextTag() : null;
			return { kind: 'asset', raw, assetId: code.assetId, holders, nextTag };
		}
		case 'location':
			return {
				kind: 'entity',
				raw,
				entityId: code.locationId,
				entity: await findEntity(code.locationId),
			};
		case 'entity':
			return {
				kind: 'entity',
				raw,
				entityId: code.entityId,
				entity: await findEntity(code.entityId),
			};
		case 'barcode':
			return {
				kind: 'barcode',
				raw,
				gtin: code.gtin,
				matches: (await barcode.items(code.gtin)).items,
			};
		case 'unknown':
			return { kind: 'unknown', raw };
	}
}
