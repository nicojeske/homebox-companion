import { describe, expect, it } from 'vitest';
import { placeName } from './placeName';

const shelf = { id: 'a', name: 'Shelf A', path: ['Home', 'Basement'] };
const other = { id: 'b', name: 'shelf a', path: ['Workbench'] };

describe('a place named short', () => {
	it('is its own name while that is unique', () => {
		expect(placeName(shelf, [shelf])).toBe('Shelf A');
	});

	it('adds the parent when another location has the name, or the other end of the move does', () => {
		expect(placeName(shelf, [shelf, other])).toBe('Basement › Shelf A');
		expect(placeName(shelf, [], other)).toBe('Basement › Shelf A');
	});

	it('stays short at top level, where there is no parent to add', () => {
		expect(placeName({ id: 'c', name: 'Shelf A', path: [] }, [shelf])).toBe('Shelf A');
	});
});
