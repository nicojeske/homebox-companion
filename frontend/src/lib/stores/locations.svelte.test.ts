import { describe, expect, it } from 'vitest';
import { locationStore } from './locations.svelte';

describe('locationStore.pathOf', () => {
	it('gives the full path of a nested location, one › between names', () => {
		locationStore.setFlatList([
			{
				id: 'garage',
				name: 'Garage',
				children: [
					{
						id: 'bench',
						name: 'Workbench',
						children: [{ id: 'shelf', name: 'Shelf A' }],
					},
				],
			},
		]);

		expect(locationStore.pathOf('shelf')).toBe('Garage › Workbench › Shelf A');
		expect(locationStore.pathOf('garage')).toBe('Garage');
		expect(locationStore.pathOf('nowhere')).toBeUndefined();
	});
});
