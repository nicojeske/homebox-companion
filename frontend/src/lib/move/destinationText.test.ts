import { describe, expect, it } from 'vitest';
import { destinationShort, destinationText, shortDate } from './destinationText';

describe('the divider text of a Destination', () => {
	it('a location reads as its path with the switch hint', () => {
		expect(destinationText({ kind: 'location', id: 'g', name: 'Garage', path: ['Home'] })).toEqual({
			title: 'Home › Garage',
			detail: null,
		});
	});

	it('Lend to reads "Lend to Jonas" since today, items keep their place', () => {
		expect(destinationText({ kind: 'lend', borrower: ' Jonas ' })).toEqual({
			title: 'Lend to Jonas',
			detail: 'since today · items keep their place',
		});
	});

	it('Lend to names the due date only when set', () => {
		expect(destinationText({ kind: 'lend', borrower: 'Jonas', dueBack: '2026-12-01' })).toEqual({
			title: 'Lend to Jonas',
			detail: 'since today · due back 1 Dec · items keep their place',
		});
	});

	it('Gone reads "Gone · Sold" dated today', () => {
		expect(destinationText({ kind: 'gone', reason: 'Sold' })).toEqual({
			title: 'Gone · Sold',
			detail: 'dated today',
		});
	});

	it('formats a due date without a time zone shift', () => {
		expect(shortDate('2027-01-09')).toBe('9 Jan');
	});
});

describe('an item as the Destination (#213 M14)', () => {
	const box = { kind: 'location', container: true, id: 't', name: 'Red Toolbox' } as const;

	it('reads "Inside …" after where it is, and names it alone in the log', () => {
		expect(destinationText({ ...box, path: ['Shelf'] }).title).toBe('Shelf › Inside Red Toolbox');
		expect(destinationShort(box)).toBe('Red Toolbox');
	});
});
