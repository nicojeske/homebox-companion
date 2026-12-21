/**
 * Locations API endpoints
 */

import { request } from './client';
import type {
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
	/** Up to four, newest first; Rooms only. */
	photos: LocationPhoto[];
}

export interface LocationOverview {
	locations: LocationOverviewEntry[];
	status: SearchIndexStatus;
}

export const locations = {
	list: (filterChildren?: boolean) => {
		const params = filterChildren !== undefined ? `?filterChildren=${filterChildren}` : '';
		return request<Location[]>(`/locations${params}`);
	},

	/** Every location with its counts and a Room's photos, from the Search index. */
	overview: (signal?: AbortSignal) => request<LocationOverview>('/locations/overview', { signal }),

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
};
