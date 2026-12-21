/**
 * Selection in Cleanup's lists (spec #45, built on spec #44): the page's `Selection` and
 * `BulkActions` controller, wired to the open kind. Rows are ticked as `TickedRow` (a problem row
 * with `id` = the item's id, which `Selection` keys on). The bars' extra action is
 * "Dismiss · reason" for the list's kind; Print tags and the other bulk actions are the shared
 * controller's, ordered as the list shows the rows (Room, then path and name).
 */
import type { ProblemRow } from '$lib/api/cleanup';
import { BulkActions, type BulkActionsOptions } from '$lib/selection/bulkActions.svelte';
import { Selection } from '$lib/selection/selection.svelte';
import { dismissSpec, type BulkTarget } from '$lib/services/bulkActions';
import type { CleanupKind } from './kinds';

export type TickedRow = ProblemRow & { id: string };

const ticked = (row: ProblemRow): TickedRow => ({ ...row, id: row.itemId });

/** What the selection needs of the Cleanup page. */
export interface SelectionPage {
	kind: CleanupKind | undefined;
	/** The open list's item ids as it shows them. */
	orderedIds: readonly string[];
	reload(): Promise<unknown>;
}

function targetOf(row: TickedRow): BulkTarget {
	return { id: row.itemId, name: row.name, photoId: row.imageId, assetId: row.assetId || null };
}

export class CleanupSelection {
	readonly selection = new Selection<TickedRow>();
	readonly bulk: BulkActions<TickedRow>;

	constructor(
		private readonly page: SelectionPage,
		options: Pick<BulkActionsOptions, 'read'> = {}
	) {
		this.bulk = new BulkActions(this.selection, targetOf, {
			...options,
			order: () => page.orderedIds,
			// A run that ends reloads the list: dismissed and printed items leave it.
			onsettled: () => void page.reload(),
			dismiss: () => {
				const kind = page.kind;
				return kind?.problem ? dismissSpec(kind.problem, kind.dismissLabel) : null;
			},
		});
	}

	/** The bars' extra button: "Dismiss · Won't tag this"; undefined where the kind has none. */
	get dismissLabel(): string | undefined {
		const kind = this.page.kind;
		return kind?.problem ? `Dismiss · ${kind.dismissLabel}` : undefined;
	}

	toggle(row: ProblemRow): void {
		this.selection.toggle(ticked(row));
	}

	/** Shift-click on the desk: the rows from the last ticked one to this. */
	range(ordered: readonly ProblemRow[], row: ProblemRow): void {
		this.selection.range(ordered.map(ticked), row.itemId);
	}

	/** Select all of one Room group (or of a plain list). */
	selectGroup(rows: readonly ProblemRow[]): void {
		this.selection.selectAll(rows.map(ticked));
	}

	groupTicked(rows: readonly ProblemRow[]): boolean {
		return this.selection.isAllTicked(rows.map((r) => r.itemId));
	}

	clearGroup(rows: readonly ProblemRow[]): void {
		this.selection.untickAll(rows.map((r) => r.itemId));
	}
}
