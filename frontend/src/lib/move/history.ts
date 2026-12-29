/**
 * What the Move task says about moves already made: the toast after Done and the recent
 * locations offered while there is no Destination.
 */
import type { UndoEntry } from '$lib/services/undoStore.svelte';
import { destinationShort, shortDate, type MoveDestination } from './destinationText';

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
export function moveSummary(
	filed: MoveDestination[],
	name: (destination: MoveDestination) => string = destinationShort
): string | null {
	const part = (kind: 'location' | 'lend', verb: string, many: string): string | null => {
		const of = filed.filter((d) => d.kind === kind);
		if (of.length === 0) return null;
		const targets = new Set(of.map((d) => (d.kind === 'location' ? d.id : destinationShort(d))));
		const to = targets.size === 1 ? name(of[0]) : `${targets.size} ${many}`;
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

/** Entries of one visit, or, stored before the visit was kept, ones close together. */
const SAME_VISIT_MS = 30 * 60 * 1000;

export interface Visit<T> {
	/** Epoch ms when the visit began (or its oldest entry was filed). */
	at: number;
	entries: T[];
}

/** The log (newest first) split into visits, newest first. */
export function byVisit<T extends { at: number; visit?: number }>(log: T[]): Visit<T>[] {
	const visits: Visit<T>[] = [];
	for (const entry of log) {
		const open = visits.at(-1);
		const last = open?.entries.at(-1);
		const joins =
			last &&
			(entry.visit !== undefined || last.visit !== undefined
				? entry.visit === last.visit
				: last.at - entry.at <= SAME_VISIT_MS);
		if (open && joins) {
			open.entries.push(entry);
			open.at = entry.visit ?? entry.at;
		} else {
			visits.push({ at: entry.visit ?? entry.at, entries: [entry] });
		}
	}
	return visits;
}

/** "Today 14:05", "Yesterday 18:30", "Mon 21 Dec, 09:10", in the device's time zone. */
export function visitLabel(at: number, now: number): string {
	const then = new Date(at);
	const two = (n: number) => String(n).padStart(2, '0');
	const time = `${two(then.getHours())}:${two(then.getMinutes())}`;
	const day = (d: Date) => d.toDateString();
	const yesterday = new Date(now);
	yesterday.setDate(yesterday.getDate() - 1);
	if (day(then) === day(new Date(now))) return `Today ${time}`;
	if (day(then) === day(yesterday)) return `Yesterday ${time}`;
	const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][then.getDay()];
	const date = shortDate(
		`${then.getFullYear()}-${two(then.getMonth() + 1)}-${two(then.getDate())}`
	);
	return `${weekday} ${date}, ${time}`;
}
