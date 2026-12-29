import { describe, expect, it } from 'vitest';
import type { NavContext } from '$lib/navigation/config';
import type { SearchCounts } from '$lib/types';
import { guideWords, homeShortcuts, lentCard, resumeDraftCard, resumeShelfCard } from './home';

const ctx = (deviceKind: 'touch' | 'mouse', printing = false): NavContext => ({
	deviceKind,
	demo: false,
	printing,
});

describe('homeShortcuts', () => {
	it('holds Move things and Scan a shelf on touch', () => {
		const rows = homeShortcuts(ctx('touch'));
		expect(rows.map((r) => [r.id, r.label, r.href])).toEqual([
			['move', 'Move things', '/move'],
			['scanShelf', 'Scan a shelf', '/shelf/location'],
		]);
	});

	it('is empty on a mouse device that cannot print, so the row is hidden', () => {
		expect(homeShortcuts(ctx('mouse'))).toEqual([]);
	});

	it('adds Print tags where the browser can print, on touch and mouse alike', () => {
		expect(homeShortcuts(ctx('touch', true)).map((r) => r.id)).toEqual([
			'move',
			'scanShelf',
			'printTags',
		]);
		expect(homeShortcuts(ctx('mouse', true)).map((r) => [r.id, r.href])).toEqual([
			['printTags', '/print-tags'],
		]);
	});
});

describe('guideWords', () => {
	it('is first and last entry', () => {
		expect(guideWords([{ name: 'Cable box' }, { name: 'Drill' }, { name: 'Wrench' }])).toBe(
			'Cable box — Wrench'
		);
	});
	it('is the single name for one entry and undefined for none', () => {
		expect(guideWords([{ name: 'Drill' }])).toBe('Drill');
		expect(guideWords([])).toBeUndefined();
	});
});

describe('lentCard', () => {
	const jonas = { id: 'a', name: 'Drill', lentTo: 'Jonas', dueBack: '2026-12-03', daysOverdue: 18 };
	const mia = { id: 'b', name: 'Ladder', lentTo: 'Mia', dueBack: '2026-12-21', daysOverdue: 0 };
	const counts = (over: Partial<SearchCounts>): SearchCounts => ({
		lent: 5,
		overdue: 0,
		gone: 1,
		firstOverdue: null,
		nextDue: null,
		...over,
	});

	it('reads "2 of 5 overdue" with the first overdue item and its borrower', () => {
		expect(lentCard(counts({ overdue: 2, firstOverdue: jonas }), '2026-12-21')).toEqual({
			count: 2,
			of: 5,
			late: true,
			breakdown: 'overdue · Drill, Jonas',
		});
	});

	it('reads "5 lent out" with the next item due when nothing is overdue', () => {
		expect(lentCard(counts({ nextDue: mia }), '2026-12-21')).toEqual({
			count: 5,
			late: false,
			breakdown: 'lent out · next Ladder, Mia, due today',
		});
		expect(
			lentCard(counts({ nextDue: { ...mia, dueBack: '2027-01-04' } }), '2026-12-21')?.breakdown
		).toBe('lent out · next Ladder, Mia, due 4\u00a0Jan\u00a02027');
	});

	it('names no next item when no loan has a due date', () => {
		expect(lentCard(counts({}), '2026-12-21')?.breakdown).toBe('lent out');
	});

	it('is hidden when nothing is lent or the counts are not known yet', () => {
		expect(lentCard(counts({ lent: 0 }))).toBeNull();
		expect(lentCard(null)).toBeNull();
	});
});

describe('resumeDraftCard', () => {
	const now = Date.UTC(2026, 0, 10, 12, 0, 0);

	it('shows the draft name, its age and the first photo', () => {
		const photo = new Blob(['x']);
		expect(resumeDraftCard({ name: 'Kabel', photo, updatedAt: now - 5 * 60_000 }, now)).toEqual({
			name: 'Kabel',
			age: '5 minutes ago',
			photo,
		});
	});

	it('says Unnamed item when the draft has no name', () => {
		expect(resumeDraftCard({ name: '  ', photo: null, updatedAt: now }, now)).toMatchObject({
			name: 'Unnamed item',
			age: 'just now',
			photo: null,
		});
	});

	it('is no card without a draft', () => {
		expect(resumeDraftCard(null, now)).toBeNull();
	});
});

describe('resumeShelfCard', () => {
	const now = 1_000_000_000;
	const base = {
		step: 'capture' as const,
		location: 'loc',
		tiles: 3,
		cards: 0,
		photo: null,
		updatedAt: now - 120_000,
	};
	const pathOf = (id: string) => (id === 'loc' ? 'Garage › Shelf 2' : undefined);

	it('counts tiles before Review and resumes on the step', () => {
		expect(resumeShelfCard(base, pathOf, now)).toEqual({
			path: 'Garage › Shelf 2',
			count: '3 tiles',
			age: '2 minutes ago',
			photo: null,
			href: '/shelf/capture?resume',
		});
	});

	it('counts cards on Review, singular for one', () => {
		const card = resumeShelfCard({ ...base, step: 'review', cards: 1 }, pathOf, now);
		expect(card).toMatchObject({ count: '1 card', href: '/shelf/review?resume' });
	});

	it('has no card without a session', () => {
		expect(resumeShelfCard(null, pathOf, now)).toBeNull();
	});

	it('has no card for an empty session (no tiles, no cards): nothing to resume', () => {
		expect(resumeShelfCard({ ...base, tiles: 0, cards: 0 }, pathOf, now)).toBeNull();
	});
});
