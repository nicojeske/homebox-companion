/**
 * How many things are inside the items a question is about (#213 M14), for the Delete and Gone
 * sheets: the things directly inside, without the asked items themselves (they go along).
 */
import { items } from '$lib/api/items';
import { runPool } from '$lib/services/bulkPool';
import { createLogger } from '$lib/utils/logger';

const log = createLogger({ prefix: 'Inside' });

/**
 * Call while a component is set up. `count` is null while it is being read (and while closed).
 * `unsure`: some contents could not be read, or the index is still being built, so the count may
 * be too low and the question says so.
 */
export function insideOf(open: () => boolean, ids: () => readonly string[]) {
	let found = $state.raw<{ of: string; count: number; unsure: boolean } | null>(null);
	/** A string, so a new array with the same ids does not read again. */
	const wanted = $derived(ids().join(' '));

	$effect(() => {
		const of = wanted;
		if (!open() || !of) {
			found = null;
			return;
		}
		let stale = false;
		const asked = of.split(' ');
		void (async () => {
			let unsure = false;
			const lists = await runPool(asked, async (id) => {
				try {
					const { items: inside, complete } = await items.contents(id);
					if (!complete) unsure = true;
					return inside;
				} catch (error) {
					log.debug('The contents did not load:', error);
					unsure = true;
					return [];
				}
			});
			const count = lists.flatMap((list) => list ?? []).filter((c) => !asked.includes(c.id)).length;
			if (!stale) found = { of, count, unsure };
		})();
		return () => (stale = true);
	});

	return {
		get count(): number | null {
			if (!wanted) return 0;
			return found?.of === wanted ? found.count : null;
		},
		get unsure(): boolean {
			return found?.of === wanted && found.unsure;
		},
	};
}

/** "3 things are inside it."; `where`: "it" or "these items". */
export const insideLine = (count: number, where: string): string =>
	`${count} ${count === 1 ? 'thing is' : 'things are'} inside ${where}.`;
/** Said when the count could not be trusted (`unsure`). */
export const UNSURE_LINE = "Couldn't check everything that may be inside.";
