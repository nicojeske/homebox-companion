import { describe, expect, it, vi } from 'vitest';
import { MergeRunner, type MergeJob } from './mergeRunner.svelte';

const rows = (n: number) =>
	Array.from({ length: n }, (_, i) => ({ id: `i${i}`, name: `Item ${i}` }));

function job(overrides: Partial<MergeJob> = {}): MergeJob {
	return {
		title: 'Merging tags',
		name: 'Merge into Cables',
		rows: rows(3),
		perform: vi.fn(async () => ({ kind: 'done' as const })),
		finish: vi.fn(async () => {}),
		doneText: 'Merged into Cables',
		...overrides,
	};
}

describe('MergeRunner', () => {
	it('shows nothing before confirm and writes nothing until then', () => {
		const runner = new MergeRunner({ refresh: vi.fn() });
		const j = job();
		runner.propose(j);

		expect(runner.pending).toBe(j);
		expect(runner.run).toBeNull();
		expect(j.perform).not.toHaveBeenCalled();
	});

	it('moves every item, then finishes, and says it merged', async () => {
		const order: string[] = [];
		const runner = new MergeRunner({ refresh: vi.fn() });
		runner.propose(
			job({
				perform: async (id) => {
					order.push(id);
					return { kind: 'done' };
				},
				finish: async () => {
					order.push('finish');
				},
			})
		);

		await runner.confirm();

		expect(order).toEqual(['i0', 'i1', 'i2', 'finish']);
		expect(runner.run?.rows.map((r) => r.status)).toEqual(['done', 'done', 'done']);
		expect(runner.run?.finished).toBe(true);
		expect(runner.counts).toEqual({ done: 3, skipped: 0, failed: 0, notDone: 0 });
	});

	it('runs four at a time', async () => {
		let inFlight = 0;
		let peak = 0;
		const runner = new MergeRunner({ refresh: vi.fn() });
		runner.propose(
			job({
				rows: rows(10),
				perform: async () => {
					inFlight++;
					peak = Math.max(peak, inFlight);
					await new Promise((r) => setTimeout(r, 1));
					inFlight--;
					return { kind: 'done' };
				},
			})
		);

		await runner.confirm();

		expect(peak).toBe(4);
	});

	it('never finishes while an item failed, and Retry failed runs the failed ones then finishes', async () => {
		let boom = true;
		const finish = vi.fn(async () => {});
		const runner = new MergeRunner({ refresh: vi.fn() });
		runner.propose(
			job({
				perform: async (id) =>
					id === 'i1' && boom ? { kind: 'failed', reason: 'Homebox said no' } : { kind: 'done' },
				finish,
			})
		);

		await runner.confirm();

		expect(finish).not.toHaveBeenCalled();
		expect(runner.problems).toEqual([
			{ id: 'i1', name: 'Item 1', kind: 'failed', reason: 'Homebox said no' },
		]);
		expect(runner.canRetry).toBe(true);
		expect(runner.run?.finished).toBe(false);

		boom = false;
		await runner.retry();

		expect(runner.problems).toEqual([]);
		expect(finish).toHaveBeenCalledOnce();
		expect(runner.run?.finished).toBe(true);
	});

	it('counts an item that was already moved as skipped and still finishes', async () => {
		const finish = vi.fn(async () => {});
		const runner = new MergeRunner({ refresh: vi.fn() });
		runner.propose(
			job({ perform: async () => ({ kind: 'noop', label: 'already moved' }), finish })
		);

		await runner.confirm();

		expect(runner.counts.skipped).toBe(3);
		expect(finish).toHaveBeenCalledOnce();
	});

	it('keeps a failing finish as a problem and finishes again on Retry failed', async () => {
		const finish = vi
			.fn<() => Promise<void>>()
			.mockRejectedValueOnce(new Error('The Tag is on 1 item'))
			.mockResolvedValueOnce();
		const perform = vi.fn(async () => ({ kind: 'done' as const }));
		const runner = new MergeRunner({ refresh: vi.fn() });
		runner.propose(job({ finish, perform, finishName: 'Deleting the merged tags' }));

		await runner.confirm();

		expect(runner.run?.finished).toBe(false);
		expect(runner.problems).toEqual([
			{
				id: 'finish',
				name: 'Deleting the merged tags',
				kind: 'failed',
				reason: 'The Tag is on 1 item',
			},
		]);

		await runner.retry();

		expect(perform).toHaveBeenCalledTimes(3);
		expect(finish).toHaveBeenCalledTimes(2);
		expect(runner.run?.finished).toBe(true);
	});

	it('Retry failed reads the job again: an item that took the merged tag meanwhile moves, then finish', async () => {
		const finish = vi
			.fn<() => Promise<void>>()
			.mockRejectedValueOnce(new Error('The Tag is on 1 item'))
			.mockResolvedValueOnce();
		const perform = vi.fn(async (id: string) => ({ kind: 'done' as const, id }));
		// Retry finds i1 again (it carries a merged Tag once more) and a new item i9.
		const rescan = vi.fn(async () => [
			{ id: 'i1', name: 'Item 1' },
			{ id: 'i9', name: 'Item 9' },
		]);
		const runner = new MergeRunner({ refresh: vi.fn() });
		runner.propose(job({ finish, perform, rescan }));
		await runner.confirm();
		perform.mockClear();

		await runner.retry();

		expect(perform.mock.calls.map((c) => c[0])).toEqual(['i1', 'i9']);
		expect(runner.run?.rows.map((r) => r.id)).toEqual(['i0', 'i1', 'i2', 'i9']);
		expect(finish).toHaveBeenCalledTimes(2);
		expect(runner.run?.finished).toBe(true);
	});

	it('Stop leaves the rest as not done and does not finish', async () => {
		const finish = vi.fn(async () => {});
		const runner = new MergeRunner({ refresh: vi.fn(), concurrency: 1 });
		runner.propose(
			job({
				rows: rows(5),
				perform: async (id) => {
					if (id === 'i1') void runner.stop();
					return { kind: 'done' };
				},
				finish,
			})
		);

		await runner.confirm();

		expect(runner.counts).toMatchObject({ done: 2, notDone: 3 });
		expect(finish).not.toHaveBeenCalled();
		expect(runner.canRetry).toBe(true);
	});

	it('refreshes the screens once at the end of a pass and closes with Done', async () => {
		const refresh = vi.fn();
		const runner = new MergeRunner({ refresh });
		runner.propose(job());

		await runner.confirm();
		expect(refresh).toHaveBeenCalled();
		expect(runner.open).toBe(true);

		runner.close();
		expect(runner.open).toBe(false);
	});
});
