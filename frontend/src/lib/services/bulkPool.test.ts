import { describe, expect, it } from 'vitest';
import { runPool } from './bulkPool';

/** A worker whose calls stay open until the test settles them. */
function manual() {
	const started: string[] = [];
	const open = new Map<string, (v: string) => void>();
	let inFlight = 0;
	let peak = 0;
	const worker = (id: string) =>
		new Promise<string>((resolve) => {
			started.push(id);
			inFlight++;
			peak = Math.max(peak, inFlight);
			open.set(id, (v) => {
				inFlight--;
				resolve(v);
			});
		});
	return { started, open, worker, peak: () => peak };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

describe('runPool', () => {
	it('starts in list order, never more than the limit at once, and starts the next as one finishes', async () => {
		const m = manual();
		const done = runPool(['a', 'b', 'c', 'd', 'e'], m.worker, { concurrency: 2 });
		await tick();
		expect(m.started).toEqual(['a', 'b']);

		m.open.get('b')!('B');
		await tick();
		expect(m.started).toEqual(['a', 'b', 'c']);

		m.open.get('a')!('A');
		m.open.get('c')!('C');
		await tick();
		m.open.get('d')!('D');
		m.open.get('e')!('E');

		expect(await done).toEqual(['A', 'B', 'C', 'D', 'E']);
		expect(m.peak()).toBe(2);
	});

	it('stops starting new work when asked, lets the running calls finish and leaves the rest undefined', async () => {
		const m = manual();
		let stop = false;
		const done = runPool(['a', 'b', 'c', 'd'], m.worker, {
			concurrency: 2,
			shouldStop: () => stop,
		});
		await tick();
		stop = true;
		m.open.get('a')!('A');
		m.open.get('b')!('B');

		expect(await done).toEqual(['A', 'B', undefined, undefined]);
		expect(m.started).toEqual(['a', 'b']);
	});

	it('reports each finished item', async () => {
		const seen: Array<[number, string]> = [];
		await runPool(['a', 'b'], async (id) => id.toUpperCase(), {
			concurrency: 4,
			onResult: (index, result) => seen.push([index, result]),
		});
		expect(seen).toEqual([
			[0, 'A'],
			[1, 'B'],
		]);
	});
});
