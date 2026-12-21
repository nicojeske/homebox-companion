/**
 * Quick-add's location default (spec #42): the last location used for an add on this device (chip
 * Last used), else empty. A location that no longer exists is dropped. A way in with a location
 * (`?location=<id>`) is a preset (`workflows/quickAddPresets.ts`), applied before this default.
 */
import { browserStorage } from './browserStorage';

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
	source: 'lastUsed';
}

export function defaultLocation(args: {
	remembered: string | null;
	/** The full path of a location, `undefined` when it doesn't exist (any more). */
	pathOf: (id: string) => string | undefined;
}): DefaultedLocation | null {
	const path = args.remembered ? args.pathOf(args.remembered) : undefined;
	return args.remembered && path !== undefined
		? { id: args.remembered, path, source: 'lastUsed' }
		: null;
}
