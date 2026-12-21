import { describe, expect, it } from 'vitest';
import type { SearchHit } from '$lib/types';
import { EMPTY_PARAMS, type SearchParams } from './params';
import { resultsView } from './resultsView';

const params = (over: Partial<SearchParams> = {}): SearchParams => ({ ...EMPTY_PARAMS, ...over });

const hit = (id: string, overdue = false): SearchHit => ({
	id,
	name: id,
	assetId: null,
	quantity: 1,
	thumbnailId: null,
	path: [],
	tags: [],
	state: {
		status: 'lent',
		loan: {
			lentTo: 'Jonas',
			lentSince: null,
			dueBack: '2026-12-01',
			dueToday: false,
			overdue,
			daysOverdue: overdue ? 20 : 0,
		},
	},
	createdAt: '2026-12-01T00:00:00Z',
	updatedAt: '2026-12-01T00:00:00Z',
	matchField: null,
	matchLabel: null,
	snippet: [],
});

const view = (p: SearchParams, over: Partial<Parameters<typeof resultsView>[0]> = {}) =>
	resultsView({ params: p, hits: [], total: 0, hasMore: false, overdue: null, ...over });

describe('resultsView: the header and how rows read', () => {
	it('an empty search is Recently added', () => {
		expect(view(params())).toEqual({
			label: 'Recently added',
			alphabetical: false,
			loanLines: false,
		});
	});

	it('a typed query counts its results', () => {
		expect(view(params({ q: 'drill' }), { total: 1 }).label).toBe('1 result');
		expect(view(params({ q: 'drill' }), { total: 12 }).label).toBe('12 results');
	});

	it('filters without a query list A-Z (guide words)', () => {
		const v = view(params({ loc: 'basement' }), { total: 6 });
		expect(v).toEqual({ label: '6 results', alphabetical: true, loanLines: false });
	});

	it('Gone names its count', () => {
		expect(view(params({ state: 'gone' }), { total: 3 }).label).toBe('Gone · 3');
	});

	describe('Lent out', () => {
		it('takes the overdue number from the counts, not the loaded rows', () => {
			const v = view(params({ state: 'lent' }), {
				hits: [hit('a', true)],
				total: 60,
				hasMore: true,
				overdue: 3,
			});
			expect(v).toEqual({ label: 'Lent out · 3 overdue', alphabetical: false, loanLines: true });
		});

		it('names how many are lent when none is overdue', () => {
			expect(view(params({ state: 'lent' }), { total: 4, overdue: 0 }).label).toBe('Lent out · 4');
		});

		it('narrowed by a filter, counts the overdue rows of the result (overdue sorts first)', () => {
			const hits = [hit('a', true), hit('b', true), hit('c')];
			const v = view(params({ state: 'lent', loc: 'garage' }), { hits, total: 3, overdue: 5 });
			expect(v.label).toBe('Lent out · 2 overdue');
		});

		it('narrowed, says "+" only while every loaded row is overdue and more are to come', () => {
			const all = [hit('a', true), hit('b', true)];
			const p = params({ state: 'lent', tags: ['tools'] });
			expect(view(p, { hits: all, total: 80, hasMore: true }).label).toBe('Lent out · 2+ overdue');
			const mixed = [hit('a', true), hit('b')];
			expect(view(p, { hits: mixed, total: 80, hasMore: true }).label).toBe('Lent out · 1 overdue');
		});

		it('counts over the rows before the counts have loaded', () => {
			const v = view(params({ state: 'lent' }), { hits: [hit('a', true), hit('b')], total: 2 });
			expect(v.label).toBe('Lent out · 1 overdue');
		});

		it('with a typed query ranks results but still reads the loan on each row', () => {
			const v = view(params({ q: 'drill', state: 'lent' }), { total: 1, overdue: 3 });
			expect(v).toEqual({ label: '1 result', alphabetical: false, loanLines: true });
		});
	});
});
