import { describe, expect, it } from 'vitest';
import type { LocationOverviewEntry } from '$lib/api/locations';
import {
	loadRecentPlaces,
	recentPlaceEntries,
	recordRecentPlace,
	RECENT_PLACES_KEY,
} from './recentPlaces';

function memoryStorage(initial?: string): Storage {
	const data = new Map<string, string>();
	if (initial !== undefined) data.set(RECENT_PLACES_KEY, initial);
	return {
		getItem: (k) => data.get(k) ?? null,
		setItem: (k, v) => void data.set(k, v),
	} as Storage;
}

const entry = (id: string, path: string[], itemCount = 0): LocationOverviewEntry => ({
	id,
	name: path[path.length - 1],
	parentId: null,
	path: path.map((name, i) => ({ id: i === path.length - 1 ? id : `p-${name}`, name })),
	itemCount,
	lentCount: 0,
	directCount: 0,
	catchAll: false,
	photos: [],
});

describe('recent places storage', () => {
	it('lists visits newest first and moves a reopened one to the front', () => {
		const s = memoryStorage();
		for (const id of ['a', 'b', 'c']) recordRecentPlace(id, s);
		expect(loadRecentPlaces(s)).toEqual(['c', 'b', 'a']);
		recordRecentPlace('a', s);
		expect(loadRecentPlaces(s)).toEqual(['a', 'c', 'b']);
	});

	it('keeps only 6', () => {
		const s = memoryStorage();
		for (const id of ['1', '2', '3', '4', '5', '6', '7']) recordRecentPlace(id, s);
		expect(loadRecentPlaces(s)).toEqual(['7', '6', '5', '4', '3', '2']);
	});

	it('survives broken storage', () => {
		expect(loadRecentPlaces(memoryStorage('{nope'))).toEqual([]);
		expect(loadRecentPlaces(memoryStorage('[1,"x"]'))).toEqual(['x']);
		expect(loadRecentPlaces(null)).toEqual([]);
		expect(recordRecentPlace('a', null)).toEqual(['a']);
	});
});

describe('recentPlaceEntries', () => {
	it('keeps the visit order and drops ids the overview no longer has', () => {
		const overview = [entry('a', ['Garage'], 3), entry('c', ['Garage', 'Shelf'], 5)];
		const got = recentPlaceEntries(['c', 'gone', 'a'], overview);
		expect(got.map((p) => p.id)).toEqual(['c', 'a']);
	});

	it('gives the last segment as name, its parent above and the nested count', () => {
		const [shelf, garage] = recentPlaceEntries(
			['s', 'g'],
			[entry('s', ['Garage', 'Shelf B'], 38), entry('g', ['Garage'], 1)]
		);
		expect(shelf).toMatchObject({ id: 's', name: 'Shelf B', parent: 'Garage', itemCount: 38 });
		expect(garage.parent).toBeNull();
	});
});
