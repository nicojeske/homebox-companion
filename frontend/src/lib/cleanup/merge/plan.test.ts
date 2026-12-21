import { describe, expect, it } from 'vitest';
import { buildPlan, defaultSurvivor, tagSummary, type MergeItem } from './plan';

const item = (id: string): MergeItem => ({ id, name: `Item ${id}` });
const cand = (id: string, name = id) => ({ id, name });

describe('defaultSurvivor', () => {
	it('is the one with the most items, the first of a tie', () => {
		const items = Object.fromEntries([
			['a', [item('1')]],
			['b', [item('1'), item('2'), item('3')]],
			['c', [item('1'), item('2'), item('3')]],
		]);
		expect(defaultSurvivor([cand('a'), cand('b'), cand('c')], items)).toBe('b');
	});

	it('is the first when nothing is known', () => {
		expect(defaultSurvivor([cand('a'), cand('b')], {})).toBe('a');
	});
});

describe('buildPlan', () => {
	const items = Object.fromEntries([
		['cabels', [item('1'), item('2'), item('3')]],
		['cables', [item('3'), item('4')]],
		['kabel', [item('2'), item('5')]],
	]);
	const picked = [cand('cabels', 'Cabels'), cand('cables', 'Cables'), cand('kabel', 'Kabel')];

	it('retags every item of the merged ones once, the survivor items that carry only it stay out', () => {
		const plan = buildPlan(picked, 'cables', 'Cables', items);

		expect(plan.survivor.id).toBe('cables');
		expect(plan.merged.map((c) => c.id)).toEqual(['cabels', 'kabel']);
		expect(plan.items.map((i) => i.id)).toEqual(['1', '2', '3', '5']);
	});

	it('trims the final name and falls back to the survivor name when it is blank', () => {
		expect(buildPlan(picked, 'cables', '  Cable   box ', items).finalName).toBe('Cable box');
		expect(buildPlan(picked, 'cables', '  ', items).finalName).toBe('Cables');
	});
});

describe('tagSummary', () => {
	it('says what moves, what is deleted last and that it cannot be undone', () => {
		const plan = buildPlan(
			[cand('a', 'Cabels'), cand('b', 'Cables'), cand('c', 'Kabel')],
			'b',
			'Cables',
			Object.fromEntries([['a', Array.from({ length: 41 }, (_, i) => item(`i${i}`))]])
		);
		expect(tagSummary(plan)).toBe(
			"41 items retagged, 2 tags deleted after every item moved. This can't be undone."
		);
	});

	it('uses the singular', () => {
		const plan = buildPlan(
			[cand('a'), cand('b')],
			'b',
			'b',
			Object.fromEntries([['a', [item('1')]]])
		);
		expect(tagSummary(plan)).toBe(
			"1 item retagged, 1 tag deleted after every item moved. This can't be undone."
		);
	});

	it('names a Tag no item carries', () => {
		const plan = buildPlan([cand('a'), cand('b')], 'b', 'b', {});
		expect(tagSummary(plan)).toBe("No items to retag, 1 tag deleted. This can't be undone.");
	});
});
