/**
 * The places last picked in a location picker on this device (spec #192), newest first, at most
 * 6: the picker's Recent group. Apart from Recent places, which are the location pages opened.
 */
import { browserStorage } from '$lib/utils/browserStorage';
import { loadIds, recordId } from './idList';

export const PICKED_PLACES_KEY = 'hbc.pickedPlaces';
export const PICKED_PLACES_MAX = 6;

export function loadPickedPlaces(storage: Storage | null = browserStorage()): string[] {
	return loadIds(PICKED_PLACES_KEY, PICKED_PLACES_MAX, storage);
}

export function recordPickedPlace(
	id: string,
	storage: Storage | null = browserStorage()
): string[] {
	return recordId(PICKED_PLACES_KEY, PICKED_PLACES_MAX, id, storage);
}
