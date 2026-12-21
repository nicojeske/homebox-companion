import { describe, expect, it } from 'vitest';
import type { ItemState, LoanState } from '$lib/types';
import { matchLineFor, miniStampFor, pathLine, rowItemOf } from './itemRow';

const loan = (over: Partial<LoanState> = {}): LoanState => ({
	lentTo: 'Jonas',
	lentSince: '2026-11-12',
	dueBack: '2026-12-30',
	overdue: false,
	dueToday: false,
	daysOverdue: 0,
	...over,
});
const lent = (over: Partial<LoanState> = {}): ItemState => ({ status: 'lent', loan: loan(over) });

describe('mini stamp', () => {
	it('is blue Lent, blue Due today, red Overdue and grey Gone', () => {
		expect(miniStampFor(lent())).toEqual({ status: 'due', label: 'Lent' });
		expect(miniStampFor(lent({ dueToday: true }))).toEqual({ status: 'due', label: 'Due today' });
		expect(miniStampFor(lent({ overdue: true, daysOverdue: 18 }))).toEqual({
			status: 'overdue',
			label: 'Overdue',
		});
		expect(
			miniStampFor({ status: 'gone', loan: null, gone: { reason: 'Sold', date: null } })
		).toEqual({ status: 'withdrawn', label: 'Gone' });
	});

	it('is absent at home', () => {
		expect(miniStampFor({ status: 'home', loan: null })).toBeNull();
	});
});

describe('match line', () => {
	const snippet = [
		{ text: 'XK-', match: false },
		{ text: '22', match: true },
	];

	it('names the field and keeps the highlighted pieces', () => {
		expect(matchLineFor({ matchField: 'serial', matchLabel: 'Serial', snippet })).toEqual({
			label: 'Serial',
			parts: snippet,
		});
	});

	it('is left out when the name, path or call number matched, or for an empty query', () => {
		expect(matchLineFor({ matchField: 'name', matchLabel: 'Name', snippet })).toBeNull();
		expect(matchLineFor({ matchField: 'location', matchLabel: 'Location', snippet })).toBeNull();
		expect(matchLineFor({ matchField: 'asset_id', matchLabel: 'Asset ID', snippet })).toBeNull();
		expect(matchLineFor({ matchField: null, matchLabel: null, snippet: [] })).toBeNull();
		expect(matchLineFor({})).toBeNull();
	});
});

describe('path line', () => {
	it('runs Rooms first', () => {
		expect(
			pathLine([
				{ id: 'a', name: 'Basement' },
				{ id: 'b', name: 'Shelf A' },
				{ id: 'c', name: 'Box 3' },
			])
		).toBe('Basement › Shelf A › Box 3');
		expect(pathLine([])).toBe('');
	});
});

describe('rowItemOf: a barcode match or an asset ID holder as a row', () => {
	const entry = {
		id: 'i1',
		name: 'Fineliner set',
		assetId: '000-044',
		thumbnailId: null,
		archived: false,
		path: [{ id: 'l1', name: 'Office' }],
	};

	it('keeps the state the server read, so a lent item gets its stamp', () => {
		const loan = {
			lentTo: 'Jonas',
			lentSince: null,
			dueBack: '2026-12-01',
			overdue: true,
			dueToday: false,
			daysOverdue: 20,
		};
		const row = rowItemOf({ ...entry, quantity: 3, state: { status: 'lent', loan } });
		expect(miniStampFor(row.state)).toEqual({ status: 'overdue', label: 'Overdue' });
		expect(row.quantity).toBe(3);
	});

	it('without a state, reads Gone from archived and counts one', () => {
		const row = rowItemOf({ ...entry, archived: true });
		expect(miniStampFor(row.state)).toEqual({ status: 'withdrawn', label: 'Gone' });
		expect(row.quantity).toBe(1);
		expect(miniStampFor(rowItemOf(entry).state)).toBeNull();
	});
});
