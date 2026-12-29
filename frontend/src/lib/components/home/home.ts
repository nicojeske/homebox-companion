/**
 * Home's logic (spec #37, Home): which shortcut dividers show, and Recently added's size and guide
 * words. Kept out of the markup so it is testable.
 */
import {
	resolveDestination,
	type NavContext,
	type NavEntry,
	type NavId,
} from '$lib/navigation/config';
import type { SearchCounts } from '$lib/types';
import { localDate, shortDate } from '$lib/utils/itemState';
import { formatAge } from '$lib/utils/formatAge';
import { idbDraftStore, type DraftSummary } from '$lib/services/quickAddDraftStore';
import { idbShelfStore, type ShelfSummary } from '$lib/services/shelfSessionStore';

/** The shortcut dividers on Home, in order. Destinations come from the nav config. */
const SHORTCUT_IDS: readonly NavId[] = ['move', 'scanShelf', 'printTags'];

/**
 * The shortcut dividers for this device. Move things and Scan a shelf are touch only; Print tags
 * shows wherever the browser can print. When none is left Home hides the whole row.
 */
export function homeShortcuts(ctx: NavContext): NavEntry[] {
	return SHORTCUT_IDS.map((id) => resolveDestination(id, ctx)).filter(
		(e): e is NavEntry => e !== null
	);
}

/** How many items Home's Recently added drawer shows. */
export const RECENT_COUNT = 8;

/** Guide words for the drawer: its first and last entry, e.g. "Cable box — Wrench". */
export function guideWords(items: readonly { name: string }[]): string | undefined {
	if (items.length === 0) return undefined;
	const first = items[0].name;
	const last = items[items.length - 1].name;
	return items.length === 1 ? first : `${first} — ${last}`;
}

/** What Home's Lent out card shows (Needs attention). */
export interface LentCard {
	count: number;
	/** The "of 5" beside an overdue count. */
	of?: number;
	/** The count is overdue: Late Red. */
	late: boolean;
	breakdown: string;
}

/**
 * The Lent out card: "2 of 5 overdue" with the most overdue item and its borrower; when nothing
 * is overdue, "5 lent out" with the next item due; `null` (no card) when nothing is lent.
 */
export function lentCard(
	counts: SearchCounts | null,
	today: string = localDate()
): LentCard | null {
	if (!counts || counts.lent === 0) return null;
	const first = counts.firstOverdue;
	if (counts.overdue > 0) {
		return {
			count: counts.overdue,
			of: counts.lent,
			late: true,
			breakdown: first ? `overdue · ${first.name}, ${first.lentTo}` : 'overdue',
		};
	}
	const next = counts.nextDue;
	let breakdown = 'lent out';
	if (next) {
		const due =
			next.dueBack && next.dueBack === today
				? 'due today'
				: `due ${shortDate(next.dueBack ?? '', today)}`;
		breakdown = `lent out · next ${next.name}, ${next.lentTo}, ${due}`;
	}
	return { count: counts.lent, late: false, breakdown };
}

/** What Home's Resume draft card shows. */
export interface ResumeDraft {
	/** The draft's name, or "Unnamed item". */
	name: string;
	/** "5 minutes ago": when the draft was last edited. */
	age: string;
	/** The draft's first photo, if it has one. */
	photo: Blob | null;
}

/** The Resume draft card (Needs attention); `null` (no card) when no draft is stored. */
export function resumeDraftCard(
	summary: DraftSummary | null,
	now: number = Date.now()
): ResumeDraft | null {
	if (!summary) return null;
	return {
		name: summary.name.trim() || 'Unnamed item',
		age: formatAge(summary.updatedAt, now),
		photo: summary.photo,
	};
}

/** The Quick-add draft stored on this device, for the Resume draft card; `null` when there is none. */
export function loadDraftSummary(): Promise<DraftSummary | null> {
	return idbDraftStore.summary();
}

/** What Home's Resume shelf scan card shows (spec #46). */
export interface ResumeShelf {
	/** The shelf's path, or "No shelf picked yet". */
	path: string;
	/** "5 tiles" before Review, "5 cards" from Review on. */
	count: string;
	/** "5 minutes ago": when the session was last touched. */
	age: string;
	photo: Blob | null;
	/** The step the session was on: tapping resumes there, without the Continue / Start new choice. */
	href: string;
}

/**
 * The Resume shelf scan card (Needs attention); `null` (no card) with no session or an empty one. A session that
 * died mid-analysis is still on Capture, so it shows its tiles and resumes there.
 */
export function resumeShelfCard(
	summary: ShelfSummary | null,
	pathOf: (id: string) => string | undefined,
	now: number = Date.now()
): ResumeShelf | null {
	// An empty session (only a location) is no session worth resuming.
	if (!summary || (summary.tiles === 0 && summary.cards === 0)) return null;
	const n = summary.step === 'review' ? summary.cards : summary.tiles;
	const noun = summary.step === 'review' ? 'card' : 'tile';
	return {
		path: (summary.location && pathOf(summary.location)) || 'No shelf picked yet',
		count: `${n} ${noun}${n === 1 ? '' : 's'}`,
		age: formatAge(summary.updatedAt, now),
		photo: summary.photo,
		href: `/shelf/${summary.step}?resume`,
	};
}

/** The shelf scan session stored on this device, for the Resume shelf scan card. */
export function loadShelfSummary(): Promise<ShelfSummary | null> {
	return idbShelfStore.summary();
}
