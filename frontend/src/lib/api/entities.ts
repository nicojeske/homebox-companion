/**
 * Entity lookups (items and locations alike, Homebox 0.26's "entities") for the scan router.
 */

import { request } from './client';
import type { ItemState } from '../types';

/** One step of a location path, from the top-level room down. */
export interface EntityPathSegment {
	id: string;
	name: string;
}

/** An item or location as a scan finds it: what it is, its photo and where it sits. */
export interface EntityHolder {
	id: string;
	name: string;
	isLocation: boolean;
	archived: boolean;
	assetId: string | null;
	/** The primary photo's attachment id, if any. */
	thumbnailId: string | null;
	/** Location path without the entity itself; empty when it has none. */
	path: EntityPathSegment[];
	quantity?: number;
	/** An item's state (lent, gone) for its mini stamp; null for a location. */
	state?: ItemState | null;
}

/** Who holds an asset ID, as far as a refusal or a move needs to name it. */
export type HolderRef = Pick<EntityHolder, 'id' | 'name' | 'isLocation'>;

/** Every holder of one asset ID (`NNN-NNN`): none, one, or two and more. */
export interface AssetHolders {
	assetId: string;
	holders: EntityHolder[];
}

export const entities = {
	/** Every item and location holding an asset ID, archived items included. */
	holdersOf: (assetId: string, signal?: AbortSignal) =>
		request<AssetHolders>(`/entities/by-asset-id/${encodeURIComponent(assetId)}`, { signal }),

	/** One item or location by ID; rejects with a 404 `ApiError` when Homebox has none. */
	get: (id: string, signal?: AbortSignal) =>
		request<EntityHolder>(`/entities/${encodeURIComponent(id)}`, { signal }),
};
