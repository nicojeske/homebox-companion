import { describe, expect, it } from 'vitest';
import type { SearchCounts } from '$lib/types';
import { SearchCountsState } from './counts.svelte';

const counts = (over: Partial<SearchCounts> = {}): SearchCounts => ({
	lent: 3,
	overdue: 1,
	gone: 2,
	firstOverdue: null,
	nextDue: null,
	...over,
});

describe('SearchCountsState', () => {
	it('knows nothing until the first answer, then reads the counts', async () => {
		const state = new SearchCountsState({ counts: async () => counts() });
		expect(state.lent).toBeNull();
		expect(state.anyOverdue).toBe(false);

		await state.refresh();

		expect([state.lent, state.overdue, state.gone, state.anyOverdue]).toEqual([3, 1, 2, true]);
	});

	it('shows no dot once nothing is overdue', async () => {
		let answer = counts();
		const state = new SearchCountsState({ counts: async () => answer });
		await state.refresh();
		answer = counts({ overdue: 0 });
		await state.refresh();
		expect(state.anyOverdue).toBe(false);
	});

	it('keeps the last numbers when a read fails', async () => {
		let fail = false;
		const state = new SearchCountsState({
			counts: async () => {
				if (fail) throw new Error('offline');
				return counts();
			},
		});
		await state.refresh();
		fail = true;
		await state.refresh();
		expect(state.lent).toBe(3);
	});

	it('runs once more when a refresh is asked for during one, so the newest state wins', async () => {
		const answers = [counts({ lent: 3 }), counts({ lent: 2 })];
		let release: () => void = () => {};
		let calls = 0;
		const state = new SearchCountsState({
			counts: async () => {
				const mine = answers[calls++];
				if (calls === 1) await new Promise<void>((resolve) => (release = resolve));
				return mine;
			},
		});

		const first = state.refresh();
		void state.refresh();
		release();
		await first;

		expect(calls).toBe(2);
		expect(state.lent).toBe(2);
	});
});
