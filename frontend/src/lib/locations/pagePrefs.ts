/**
 * The location page's one remembered choice (spec #43, ticket #124): Include sub-locations, kept
 * on this device for every location page. Show gone is deliberately not kept.
 */
import { browserStorage } from '$lib/utils/browserStorage';

export const INCLUDE_SUB_KEY = 'hbc.locationIncludeSub';

export function loadIncludeSub(storage: Storage | null = browserStorage()): boolean {
	try {
		return storage?.getItem(INCLUDE_SUB_KEY) === '1';
	} catch {
		return false;
	}
}

export function saveIncludeSub(on: boolean, storage: Storage | null = browserStorage()): void {
	try {
		if (on) storage?.setItem(INCLUDE_SUB_KEY, '1');
		else storage?.removeItem(INCLUDE_SUB_KEY);
	} catch {
		// private mode: the choice lasts until the page closes
	}
}
