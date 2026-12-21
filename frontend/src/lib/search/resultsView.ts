/**
 * How Search's results read (spec #41, Results): the section header naming what is listed, whether
 * the list is A-Z (guide words), and whether each row's third line reads the loan.
 *
 * - An empty search is "Recently added"; a typed query or filters count their results.
 * - Filters without a query and no State list A-Z.
 * - Gone: "Gone · 4".
 * - Lent out: "Lent out · 3 overdue" (or "Lent out · 4" when none is), and every row reads its loan
 *   ("Jonas · due 1 Dec"), also under a typed query. The overdue number is the counts' (the whole
 *   Lent out view); a Tags or Location filter narrows the list, so then it counts the overdue rows
 *   of the result, which sort first ("2+" while every loaded row is overdue and more are to come).
 */
import type { SearchHit } from '$lib/types';
import { hasFilters, type SearchParams } from './params';

export interface ResultsInput {
	params: SearchParams;
	/** The rows loaded so far. */
	hits: readonly SearchHit[];
	/** Hits across every page. */
	total: number;
	/** More pages are to come. */
	hasMore: boolean;
	/** Overdue loans across the inventory (`searchCounts`); null before the counts loaded. */
	overdue: number | null;
}

export interface ResultsView {
	label: string;
	/** A-Z: the header carries the guide words of the rows in view. */
	alphabetical: boolean;
	/** Each row's third line reads the loan instead of the match line. */
	loanLines: boolean;
}

export function resultsView({ params, hits, total, hasMore, overdue }: ResultsInput): ResultsView {
	const typed = params.q.trim() !== '';
	const filtered = hasFilters(params);
	const loanLines = params.state === 'lent';
	const alphabetical = !typed && filtered && params.state === 'any';
	let label = `${total} ${total === 1 ? 'result' : 'results'}`;
	if (!typed && !filtered) label = 'Recently added';
	else if (!typed && params.state === 'gone') label = `Gone · ${total}`;
	else if (!typed && params.state === 'lent') {
		const late = overdueLabel(params, hits, hasMore, overdue);
		label = late ? `Lent out · ${late} overdue` : `Lent out · ${total}`;
	}
	return { label, alphabetical, loanLines };
}

/** "3", "2+" or null (none overdue). */
function overdueLabel(
	params: SearchParams,
	hits: readonly SearchHit[],
	hasMore: boolean,
	overdue: number | null
): string | null {
	const narrowed = params.tags.length > 0 || params.loc !== null;
	if (!narrowed && overdue !== null) return overdue > 0 ? String(overdue) : null;
	const loaded = hits.filter((h) => h.state.loan?.overdue).length;
	if (loaded === 0) return null;
	return `${loaded}${hasMore && loaded === hits.length ? '+' : ''}`;
}
