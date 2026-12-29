/**
 * The words of a Move log row (#213 M18, M1): where the item went, what changed, or why nothing
 * did. No arrow without an origin.
 */
import type { LogRow } from '$lib/workflows/moveTask.svelte';

/** "scanned twice", "scanned 3 times"; `times` is how often it was scanned again. */
function scannedAgain(times: number): string {
	return times === 1 ? 'scanned twice' : `scanned ${times + 1} times`;
}

/**
 * The sub-line of a settled or filing row. `what` is what changed ("moved", "undone"...), shown
 * after the places; `before` and `after` surround it.
 */
export function rowLine(row: LogRow): { before: string; what: string; after: string } {
	const way = row.origin
		? `${row.origin} → ${row.destination}`
		: row.kind
			? `to ${row.destination}`
			: '';
	const line = (what: string, after = '') => ({
		before: way ? `${way} · ` : '',
		what,
		after,
	});
	if (row.status === 'queued') return line('filing…');
	if (row.status === 'failed') {
		return line(row.retired ? 'not moved, filed again since' : row.reason);
	}
	if (row.undone) return line('undone');
	const again = row.repeat ? ` · ${scannedAgain(row.repeat.times)}` : '';
	if (row.status === 'noop') {
		const where =
			row.kind === 'location'
				? `Already in ${row.destination}`
				: row.label.charAt(0).toUpperCase() + row.label.slice(1);
		return { before: '', what: where, after: again };
	}
	if (row.changedAgain) return line('changed again above');
	const inside =
		row.inside > 0 ? ` with ${row.inside} ${row.inside === 1 ? 'thing' : 'things'} inside` : '';
	return line(row.label, inside + again);
}
