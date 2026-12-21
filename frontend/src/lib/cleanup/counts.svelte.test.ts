import { describe, expect, it } from 'vitest';
import type { CleanupOverview } from '$lib/api/cleanup';
import { CleanupCountsState } from './counts.svelte';

const overview = (total: number): CleanupOverview => ({
	counts: { no_photo: total },
	total,
	rooms: {},
	dismissed: 0,
	building: false,
});

const state = (answers: number[]) => {
	const asked: number[] = [];
	const counts = new CleanupCountsState({
		overview: async () => {
			asked.push(1);
			return overview(answers.shift() ?? 0);
		},
	});
	return { counts, asked };
};

describe('CleanupCountsState', () => {
	it('is null until the first answer, then the total', async () => {
		const { counts } = state([12]);
		expect(counts.total).toBeNull();
		await counts.refresh();
		expect(counts.total).toBe(12);
	});

	it('adjust moves the shown total at once, never below zero', async () => {
		const { counts } = state([2]);
		await counts.refresh();
		counts.adjust(-1);
		expect(counts.total).toBe(1);
		counts.adjust(-5);
		expect(counts.total).toBe(0);
		counts.adjust(3);
		expect(counts.total).toBe(3);
	});

	it('runs a refresh asked for during one again afterwards, so the newest wins', async () => {
		const { counts, asked } = state([1, 2]);
		const first = counts.refresh();
		void counts.refresh();
		await first;
		expect(asked).toHaveLength(2);
		expect(counts.total).toBe(2);
	});

	it('keeps the last number when a read fails, and forgets on reset', async () => {
		let fail = false;
		const counts = new CleanupCountsState({
			overview: async () => {
				if (fail) throw new Error('down');
				return overview(4);
			},
		});
		await counts.refresh();
		fail = true;
		await counts.refresh();
		expect(counts.total).toBe(4);
		counts.reset();
		expect(counts.total).toBeNull();
	});

	it('keeps the whole overview for Home, and drops it on reset', async () => {
		const { counts } = state([7]);
		expect(counts.overview).toBeNull();
		await counts.refresh();
		expect(counts.overview?.counts).toEqual({ no_photo: 7 });
		counts.reset();
		expect(counts.overview).toBeNull();
	});
});
