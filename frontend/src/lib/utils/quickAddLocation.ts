/**
 * Quick-add's location default (spec #42): `?location=<id>` (chip From location page), else the
 * last location used for an add on this device (chip Last used), else empty. A location that no
 * longer exists is dropped.
 */
import { browserStorage } from './browserStorage';
import type { FieldSource } from '$lib/workflows/quickAddForm.svelte';

export const LAST_LOCATION_KEY = 'hbc.quickAdd.lastLocation';

export function loadLastLocation(storage: Storage | null = browserStorage()): string | null {
	try {
		return storage?.getItem(LAST_LOCATION_KEY) || null;
	} catch {
		return null;
	}
}

/** Written on every successful save. */
export function saveLastLocation(id: string, storage: Storage | null = browserStorage()): void {
	try {
		storage?.setItem(LAST_LOCATION_KEY, id);
	} catch {
		// Private mode or a full disk: the default is a convenience only.
	}
}

export interface DefaultedLocation {
	id: string;
	path: string;
	source: FieldSource;
}

export function defaultLocation(args: {
	fromQuery: string | null;
	remembered: string | null;
	/** The full path of a location, `undefined` when it doesn't exist (any more). */
	pathOf: (id: string) => string | undefined;
}): DefaultedLocation | null {
	const candidates: [string | null, FieldSource][] = [
		[args.fromQuery, 'locationPage'],
		[args.remembered, 'lastUsed'],
	];
	for (const [id, source] of candidates) {
		const path = id ? args.pathOf(id) : undefined;
		if (id && path !== undefined) return { id, path, source };
	}
	return null;
}
