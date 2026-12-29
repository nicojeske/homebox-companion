/**
 * What the Move task says about moves already made: the toast after Done and the recent
 * locations offered while there is no Destination.
 */
import type { UndoEntry } from '$lib/services/undoStore.svelte';
import { destinationShort, type MoveDestination } from './destinationText';

/** One offered location, as it was named when something was last moved there. */
export interface RecentLocation {
	id: string;
	name: string;
	path: string[];
}

const RECENT_MAX = 6;

/** The locations of the log's (newest first) moves, each once. Lend, Gone and items are not places. */
export function recentLocations(log: UndoEntry[], without: string[]): RecentLocation[] {
	const found: RecentLocation[] = [];
	for (const { under, status = 'done', undone } of log) {
		if (under?.kind !== 'location' || under.container || status !== 'done' || undone) continue;
		if (without.includes(under.id) || found.some((l) => l.id === under.id)) continue;
		found.push({ id: under.id, name: under.name, path: under.path ?? [] });
		if (found.length === RECENT_MAX) break;
	}
	return found;
}

/**
 * "6 moved to Workbench", "9 moved to 3 places", "2 lent to Jonas", "1 marked gone", from the
 * Destination of each moved item; null when there is none.
 */
export function moveSummary(filed: MoveDestination[]): string | null {
	const part = (kind: 'location' | 'lend', verb: string, many: string): string | null => {
		const of = filed.filter((d) => d.kind === kind);
		if (of.length === 0) return null;
		const targets = new Set(of.map((d) => (d.kind === 'location' ? d.id : destinationShort(d))));
		const to = targets.size === 1 ? destinationShort(of[0]) : `${targets.size} ${many}`;
		return `${of.length} ${verb} to ${to}`;
	};
	const gone = filed.filter((d) => d.kind === 'gone').length;
	const parts = [
		part('location', 'moved', 'places'),
		part('lend', 'lent', 'people'),
		gone ? `${gone} marked gone` : null,
	].filter(Boolean);
	return parts.length ? parts.join(' · ') : null;
}
