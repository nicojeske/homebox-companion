/**
 * Locations API endpoints
 */

import { request } from './client';
import type {
	ItemState,
	Location,
	LocationTreeNode,
	LocationCreateRequest,
	LocationUpdateRequest,
	SearchIndexStatus,
} from '../types';

/** A photo from inside a location; its thumbnail is `/items/{itemId}/attachments/{imageId}`. */
export interface LocationPhoto {
	itemId: string;
	imageId: string;
}

/** One location with the Search index's facts (`GET /api/locations/overview`). */
export interface LocationOverviewEntry {
	id: string;
	name: string;
	parentId: string | null;
	/** Rooms first, the location itself last. */
	path: { id: string; name: string }[];
	/** Items in it and below it; gone ones not. */
	itemCount: number;
	lentCount: number;
	/** Items directly in it. */
	directCount: number;
	/** Flagged as a Catch-all location. */
	catchAll: boolean;
	/** Up to four, newest first; Rooms only. */
	photos: LocationPhoto[];
}

export interface LocationOverview {
	locations: LocationOverviewEntry[];
	status: SearchIndexStatus;
}

/** One location's page (`GET /api/locations/{id}/page`). */
export interface LocationPage {
	location: {
		id: string;
		name: string;
		description: string;
		/** Rooms first, the location itself last. */
		path: { id: string; name: string }[];
		/** Flagged as a Catch-all location. */
		catchAll: boolean;
	};
	/** Over everything inside: items (gone ones not), the lent ones of those, the gone ones, and the open item problems (`toFix`). */
	counts: { items: number; lent: number; gone: number; toFix: number };
	/** Direct sub-locations A-Z; `nestedCount` counts items in it and below it. */
	subLocations: {
		id: string;
		name: string;
		nestedCount: number;
		/** Open item problems in it and below it (Cleanup's count, scoped). */
		toFix: number;
		catchAll: boolean;
		photos: LocationPhoto[];
	}[];
	/** A-Z. `subLocation`: where it is, when it is not directly here. */
	items: LocationPageItem[];
	status: SearchIndexStatus;
}

export interface LocationPageItem {
	id: string;
	name: string;
	imageId: string | null;
	assetId: string | null;
	state: ItemState;
	subLocation: { id: string; name: string } | null;
	/** For the bulk actions: what the item carries and the location it is in itself. */
	tags: { id: string; name: string }[];
	locationId: string | null;
	/** What it sits in directly: the location or a container item (a merge moves only the first). */
	parentId: string | null;
	/** The item's open Cleanup problems (the cell's badge). */
	problems: number;
}

export interface LocationPageOptions {
	/** Also list the items in sub-locations. */
	includeSub?: boolean;
	/** Also list the gone items. */
	showGone?: boolean;
}

export const locations = {
	list: (filterChildren?: boolean) => {
		const params = filterChildren !== undefined ? `?filterChildren=${filterChildren}` : '';
		return request<Location[]>(`/locations${params}`);
	},

	/** Every location with its counts and a Room's photos, from the Search index. */
	overview: (signal?: AbortSignal) => request<LocationOverview>('/locations/overview', { signal }),

	/** One location with its tiles and items, from the Search index; 404 for an unknown id. */
	page: (id: string, options: LocationPageOptions = {}, signal?: AbortSignal) => {
		const query = new URLSearchParams();
		if (options.includeSub) query.set('include_sub', 'true');
		if (options.showGone) query.set('show_gone', 'true');
		const suffix = query.size > 0 ? `?${query}` : '';
		return request<LocationPage>(`/locations/${id}/page${suffix}`, { signal });
	},

	tree: () => request<LocationTreeNode[]>('/locations/tree'),

	get: (id: string) => request<Location>(`/locations/${id}`),

	create: (data: LocationCreateRequest) =>
		request<Location>('/locations', {
			method: 'POST',
			body: JSON.stringify(data),
		}),

	update: (id: string, data: LocationUpdateRequest) =>
		request<Location>(`/locations/${id}`, {
			method: 'PATCH',
			body: JSON.stringify(data),
		}),

	/**
	 * Delete a location. Only an empty one, or one holding only gone items when `moveGoneTo` names
	 * where they go (they stay gone); the server answers 409 otherwise.
	 */
	remove: (id: string, moveGoneTo?: string) => {
		const suffix = moveGoneTo ? `?move_gone_to=${encodeURIComponent(moveGoneTo)}` : '';
		return request<void>(`/locations/${id}${suffix}`, { method: 'DELETE' });
	},
};
