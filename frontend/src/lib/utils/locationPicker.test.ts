import { describe, expect, it } from 'vitest';
import type { FlatLocation } from '$lib/stores/locations.svelte';
import { pickerRows, recentRows } from './locationPicker';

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

// The store builds the flat list from the tree: each location carries its children.
for (const entry of LIST) {
	const parentPath = entry.path.split(' › ').slice(0, -1).join(' › ');
	LIST.find((p) => p.path === parentPath)?.location.children?.push(entry.location);
}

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

	it('excludes by the tree, not by the path text: same-named siblings keep their descendants', () => {
		const node = (id: string, name: string, children: FlatLocation['location'][] = []) => ({
			id,
			name,
			description: '',
			itemCount: 0,
			children,
		});
		const inner = node('x2', 'Box');
		const twin = node('s2', 'Shelf', [inner]);
		const mine = node('s1', 'Shelf', [node('x1', 'Tray')]);
		const tree: FlatLocation[] = [
			{ location: node('g', 'Garage'), path: 'Garage', displayName: 'Garage' },
			{ location: mine, path: 'Garage › Shelf', displayName: 'Shelf' },
			{ location: mine.children[0], path: 'Garage › Shelf › Tray', displayName: 'Tray' },
			{ location: twin, path: 'Garage › Shelf', displayName: 'Shelf' },
			{ location: inner, path: 'Garage › Shelf › Box', displayName: 'Box' },
		];
		expect(pickerRows(tree, '', undefined, 's1').map((r) => r.id)).toEqual(['g', 's2', 'x2']);
	});

	it('does not mistake a name holding the separator for a descendant', () => {
		const node = (id: string, name: string) => ({
			id,
			name,
			description: '',
			itemCount: 0,
			children: [],
		});
		const tree: FlatLocation[] = [
			{ location: node('a', 'Box'), path: 'Box', displayName: 'Box' },
			{ location: node('b', 'Box › Lid'), path: 'Box › Lid', displayName: 'Box › Lid' },
		];
		expect(pickerRows(tree, '', undefined, 'a').map((r) => r.id)).toEqual(['b']);
	});

	it('leaves out the given ids too (catch-all locations and what is below them)', () => {
		const rows = pickerRows(LIST, '', null, null, new Set(['w', 'a']));
		expect(rows.map((r) => r.id)).toEqual(['g', 'c', 'b']);
		expect(pickerRows(LIST, 'shelf', null, null, new Set(['a'])).map((r) => r.id)).toEqual(['b']);
	});
});

describe('recentRows', () => {
	it('takes the picked places in their own order, with their rows', () => {
		const rows = recentRows(['b', 'a'], pickerRows(LIST, '', 'a'), { herePickable: true });

		expect(rows.map((r) => [r.id, r.parentPath, r.here])).toEqual([
			['b', 'Cellar', false],
			['a', 'Garage › Workbench', true],
		]);
	});

	it('leaves out the place the item is in, unless it can be picked', () => {
		const rows = recentRows(['b', 'a'], pickerRows(LIST, '', 'a'), { herePickable: false });
		expect(rows.map((r) => r.id)).toEqual(['b']);
	});

	it('leaves out a place that is gone or that this picker excludes', () => {
		const rows = recentRows(
			['nope', 'a', 'b', 'c'],
			pickerRows(LIST, '', null, 'w', new Set(['c'])),
			{ herePickable: false }
		);
		expect(rows.map((r) => r.id)).toEqual(['b']);
	});
});
