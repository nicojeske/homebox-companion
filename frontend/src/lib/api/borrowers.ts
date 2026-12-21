/**
 * Borrowers API (spec #40): the companion's list of who items have been lent to, shared by
 * every device. Names are added by lending (`items.lend`).
 */

import { request } from './client';

export const borrowers = {
	/** Names containing `q` (case-insensitive; all when blank), most recently used first. */
	suggest: (q: string, signal?: AbortSignal) =>
		request<{ names: string[] }>(`/borrowers?q=${encodeURIComponent(q)}`, { signal }).then(
			(r) => r.names
		),

	/** Remove a name from the list only; items lent to it keep it. */
	remove: (name: string) =>
		request<void>(`/borrowers?name=${encodeURIComponent(name)}`, { method: 'DELETE' }),
};
