import { beforeEach, describe, expect, it } from 'vitest';
import { loadPickedPlaces, PICKED_PLACES_KEY, recordPickedPlace } from './pickedPlaces';
import { loadRecentPlaces } from './recentPlaces';

function memoryStorage(): Storage {
	const map = new Map<string, string>();
	return {
		getItem: (key: string) => map.get(key) ?? null,
		setItem: (key: string, value: string) => void map.set(key, value),
	} as Storage;
}

describe('picked places', () => {
	let storage: Storage;
	beforeEach(() => (storage = memoryStorage()));

	it('keeps at most six, newest first, each once', () => {
		for (const id of ['1', '2', '3', '4', '5', '6', '7', '3']) recordPickedPlace(id, storage);

		expect(loadPickedPlaces(storage)).toEqual(['3', '7', '6', '5', '4', '2']);
	});

	it('is a list of its own, apart from Recent places', () => {
		recordPickedPlace('a', storage);

		expect(loadRecentPlaces(storage)).toEqual([]);
	});

	it('reads broken or missing storage as empty', () => {
		storage.setItem(PICKED_PLACES_KEY, '{');
		expect(loadPickedPlaces(storage)).toEqual([]);
		expect(loadPickedPlaces(null)).toEqual([]);
		expect(recordPickedPlace('a', null)).toEqual(['a']);
	});
});
