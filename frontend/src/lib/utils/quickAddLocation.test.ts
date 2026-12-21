import { describe, expect, it } from 'vitest';
import {
	LAST_LOCATION_KEY,
	defaultLocation,
	loadLastLocation,
	saveLastLocation,
} from './quickAddLocation';

function memoryStorage(initial: Record<string, string> = {}): Storage {
	const data = new Map(Object.entries(initial));
	return {
		getItem: (k) => data.get(k) ?? null,
		setItem: (k, v) => void data.set(k, v),
		removeItem: (k) => void data.delete(k),
		clear: () => data.clear(),
		key: () => null,
		get length() {
			return data.size;
		},
	};
}

const known = new Map([
	['a', 'Garage › Shelf A'],
	['b', 'Attic'],
]);
const pathOf = (id: string) => known.get(id);

describe('last location used', () => {
	it('is written on a save and read back', () => {
		const storage = memoryStorage();
		expect(loadLastLocation(storage)).toBeNull();
		saveLastLocation('a', storage);
		expect(storage.getItem(LAST_LOCATION_KEY)).toBe('a');
		expect(loadLastLocation(storage)).toBe('a');
	});

	it('survives a missing storage', () => {
		expect(() => saveLastLocation('a', null)).not.toThrow();
		expect(loadLastLocation(null)).toBeNull();
	});
});

describe('defaultLocation', () => {
	it('prefers ?location= with the From location page chip', () => {
		expect(defaultLocation({ fromQuery: 'a', remembered: 'b', pathOf })).toEqual({
			id: 'a',
			path: 'Garage › Shelf A',
			source: 'locationPage',
		});
	});

	it('else the remembered location with the Last used chip', () => {
		expect(defaultLocation({ fromQuery: null, remembered: 'b', pathOf })).toEqual({
			id: 'b',
			path: 'Attic',
			source: 'lastUsed',
		});
	});

	it('drops a remembered location that no longer exists', () => {
		expect(defaultLocation({ fromQuery: null, remembered: 'gone', pathOf })).toBeNull();
	});

	it('falls back to the remembered one when the query location does not exist', () => {
		expect(defaultLocation({ fromQuery: 'gone', remembered: 'b', pathOf })?.id).toBe('b');
	});

	it('is empty with neither', () => {
		expect(defaultLocation({ fromQuery: null, remembered: null, pathOf })).toBeNull();
	});
});
