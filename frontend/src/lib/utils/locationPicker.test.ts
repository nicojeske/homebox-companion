import { describe, expect, it } from 'vitest';
import type { FlatLocation } from '$lib/stores/locations.svelte';
import { pickerRows } from './locationPicker';

function flat(path: string, id: string): FlatLocation {
	const name = path.split(' › ').at(-1)!;
	return {
		location: { id, name, description: '', itemCount: 0, children: [] },
		path,
		displayName: name,
	};
}

const LIST = [
	flat('Garage', 'g'),
	flat('Garage › Workbench', 'w'),
	flat('Garage › Workbench › Shelf A', 'a'),
	flat('Cellar', 'c'),
	flat('Cellar › Shelf B', 'b'),
];

describe('pickerRows', () => {
	it('lists the tree depth-first with depth and parent path when nothing is typed', () => {
		const rows = pickerRows(LIST, '  ');

		expect(rows.map((r) => [r.name, r.depth, r.parentPath])).toEqual([
			['Garage', 0, ''],
			['Workbench', 1, 'Garage'],
			['Shelf A', 2, 'Garage › Workbench'],
			['Cellar', 0, ''],
			['Shelf B', 1, 'Cellar'],
		]);
	});

	it('matches every typed word anywhere in the path, ignoring case', () => {
		expect(pickerRows(LIST, 'garage shelf').map((r) => r.id)).toEqual(['a']);
		expect(pickerRows(LIST, 'SHELF').map((r) => r.id)).toEqual(['a', 'b']);
		expect(pickerRows(LIST, 'nothing here')).toEqual([]);
	});

	it('puts names that start with the typed word first', () => {
		expect(pickerRows(LIST, 'w').map((r) => r.id)).toEqual(['w', 'a']);
	});

	it('marks the location the item is in', () => {
		expect(pickerRows(LIST, '', 'w').find((r) => r.here)?.id).toBe('w');
	});

	it('leaves out the excluded location and everything inside it', () => {
		const rows = pickerRows(LIST, '', undefined, 'w');
		expect(rows.map((r) => r.id)).toEqual(['g', 'c', 'b']);
		expect(pickerRows(LIST, 'shelf', undefined, 'w').map((r) => r.id)).toEqual(['b']);
	});
});
