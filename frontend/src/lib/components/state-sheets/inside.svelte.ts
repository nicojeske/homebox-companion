/**
 * How many things are inside the items a question is about (#213 M14), for the Delete and Gone
 * sheets: the things directly inside, without the asked items themselves (they go along).
 */
import { items } from '$lib/api/items';
import { runPool } from '$lib/services/bulkPool';
import { createLogger } from '$lib/utils/logger';

const log = createLogger({ prefix: 'Inside' });

/**
 * Call while a component is set up. `count` is null while it is being read (and while closed); an
 * item whose contents cannot be read counts as empty.
 */
export function insideOf(open: () => boolean, ids: () => readonly string[]) {
	let found = $state.raw<{ of: string; count: number } | null>(null);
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
			const lists = await runPool(asked, async (id) => {
				try {
					return (await items.contents(id)).items;
				} catch (error) {
					log.debug('The contents did not load:', error);
					return [];
				}
			});
			const count = lists.flatMap((list) => list ?? []).filter((c) => !asked.includes(c.id)).length;
			if (!stale) found = { of, count };
		})();
		return () => (stale = true);
	});

	return {
		get count(): number | null {
			if (!wanted) return 0;
			return found?.of === wanted ? found.count : null;
		},
	};
}

/** "3 things are inside it."; `where`: "it" or "these items". */
export const insideLine = (count: number, where: string): string =>
	`${count} ${count === 1 ? 'thing is' : 'things are'} inside ${where}.`;
