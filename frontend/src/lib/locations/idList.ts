/**
 * A short newest-first list of ids kept in localStorage: Recent places and picked places. The ids
 * are resolved against what the server has when shown, so a stale one simply drops out.
 */

export function loadIds(key: string, max: number, storage: Storage | null): string[] {
	try {
		const parsed: unknown = JSON.parse(storage?.getItem(key) ?? '[]');
		if (!Array.isArray(parsed)) return [];
		return parsed.filter((id): id is string => typeof id === 'string').slice(0, max);
	} catch {
		return [];
	}
}

/** Puts the id at the front, once. */
export function recordId(key: string, max: number, id: string, storage: Storage | null): string[] {
	const next = [id, ...loadIds(key, max, storage).filter((x) => x !== id)].slice(0, max);
	try {
		storage?.setItem(key, JSON.stringify(next));
	} catch {
		// Storage full or blocked: these lists are a convenience.
	}
	return next;
}
