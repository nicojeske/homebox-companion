/**
 * The bulk runner's work queue (spec #44): run `worker` over `items` with at most `concurrency`
 * calls in flight, starting them in list order and the next one as soon as one finishes. Results
 * come back by original index; an item never started (the run was stopped) stays `undefined`.
 * Four in flight is what the probe (#132) found safe against the server's write limiter.
 */
export const BULK_CONCURRENCY = 4;

export interface PoolOptions<R> {
	concurrency?: number;
	/** Asked before each start: true stops starting, running calls finish. */
	shouldStop?: () => boolean;
	/** Called as each item finishes, with its index in `items`. */
	onResult?: (index: number, result: R) => void;
}

export async function runPool<T, R>(
	items: readonly T[],
	worker: (item: T, index: number) => Promise<R>,
	options: PoolOptions<R> = {}
): Promise<Array<R | undefined>> {
	const { concurrency = BULK_CONCURRENCY, shouldStop, onResult } = options;
	const results: Array<R | undefined> = new Array(items.length).fill(undefined);
	let next = 0;
	async function lane(): Promise<void> {
		while (next < items.length && !shouldStop?.()) {
			const index = next++;
			const result = await worker(items[index], index);
			results[index] = result;
			onResult?.(index, result);
		}
	}
	await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, lane));
	return results;
}
