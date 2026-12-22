import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CardDuplicates, DuplicateCardInput } from '$lib/api/items';
import { ShelfDuplicates } from './shelfDuplicates.svelte';

const card = (id: string, name = '', barcode = ''): DuplicateCardInput => ({
	id,
	name,
	serial: '',
	barcode,
});
const reply = (cards: DuplicateCardInput[]): { cards: CardDuplicates[] } => ({
	cards: cards.map((c) => ({ id: c.id, candidates: [], matches: [] })),
});

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function make() {
	const check = vi.fn(async (cards: DuplicateCardInput[]) => reply(cards));
	return { check, dup: new ShelfDuplicates({ check, debounceMs: 600 }) };
}

describe('ShelfDuplicates', () => {
	it('checks when cards first appear, at once', async () => {
		const { check, dup } = make();
		dup.watch([card('a', 'Drill')]);
		await vi.advanceTimersByTimeAsync(0);
		expect(check).toHaveBeenCalledTimes(1);
		expect(Object.keys(dup.results)).toEqual(['a']);
	});

	it('debounces name changes and skips unchanged cards', async () => {
		const { check, dup } = make();
		dup.watch([card('a', 'D')]);
		await vi.advanceTimersByTimeAsync(0);
		dup.watch([card('a', 'Dr')]);
		dup.watch([card('a', 'Dri')]);
		dup.watch([card('a', 'Dri')]);
		await vi.advanceTimersByTimeAsync(599);
		expect(check).toHaveBeenCalledTimes(1);
		await vi.advanceTimersByTimeAsync(1);
		expect(check).toHaveBeenCalledTimes(2);
		expect(check.mock.calls[1][0][0].name).toBe('Dri');
		dup.watch([card('a', 'Dri')]);
		await vi.advanceTimersByTimeAsync(1000);
		expect(check).toHaveBeenCalledTimes(2);
	});

	it('a changed barcode checks at once', async () => {
		const { check, dup } = make();
		dup.watch([card('a', 'Drill')]);
		await vi.advanceTimersByTimeAsync(0);
		dup.watch([card('a', 'Drill', '4006381333931')]);
		await vi.advanceTimersByTimeAsync(0);
		expect(check).toHaveBeenCalledTimes(2);
	});

	it('an empty list clears the results; a failure keeps them and retries on the next change', async () => {
		const { check, dup } = make();
		dup.watch([card('a', 'Drill')]);
		await vi.advanceTimersByTimeAsync(0);
		check.mockRejectedValueOnce(new Error('down'));
		dup.watch([card('a', 'Drill', '1')]);
		await vi.advanceTimersByTimeAsync(0);
		expect(Object.keys(dup.results)).toEqual(['a']);
		dup.watch([card('a', 'Drill', '1')]);
		await vi.advanceTimersByTimeAsync(0);
		expect(check).toHaveBeenCalledTimes(3);
		dup.watch([]);
		expect(dup.results).toEqual({});
	});

	it('a failed check says so, and Retry asks again for the same cards', async () => {
		const { check, dup } = make();
		check.mockRejectedValueOnce(new Error('offline'));
		dup.watch([card('a', 'Drill')]);
		await vi.advanceTimersByTimeAsync(0);
		expect(dup.failed).toBe(true);
		dup.retry();
		await vi.advanceTimersByTimeAsync(0);
		expect(check).toHaveBeenCalledTimes(2);
		expect(check.mock.calls[1][0]).toEqual([card('a', 'Drill')]);
		expect(dup.failed).toBe(false);
		expect(Object.keys(dup.results)).toEqual(['a']);
	});
});
