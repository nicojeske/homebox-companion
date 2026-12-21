/**
 * Tags API endpoints
 */

import { request } from './client';
import type { Tag } from '../types';

export const tags = {
	/** The items that carry the Tag itself, Gone ones too (what a merge retags). */
	items: (id: string) =>
		request<{ items: Array<{ id: string; name: string }> }>(
			`/tags/${encodeURIComponent(id)}/items`
		),
	list: () => request<Tag[]>('/tags'),
	create: (data: { name: string; description?: string; color?: string }) =>
		request<Tag>('/tags', { method: 'POST', body: JSON.stringify(data) }),
	/** Rename; 409 when another Tag has the name. */
	rename: (id: string, name: string) =>
		request<{ id: string; name: string }>(`/tags/${encodeURIComponent(id)}`, {
			method: 'PATCH',
			body: JSON.stringify({ name }),
		}),
	/** Delete; Homebox takes it off every item. `onlyIfUnused`: 409 when an item carries it. */
	remove: (id: string, opts: { onlyIfUnused?: boolean } = {}) =>
		request<{ removedFrom: number }>(
			`/tags/${encodeURIComponent(id)}${opts.onlyIfUnused ? '?only_if_unused=true' : ''}`,
			{ method: 'DELETE' }
		),
};
