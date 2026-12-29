/**
 * Where a way into the shelf scan lands (spec #46). The layout asks once, after the stored
 * session is read: from the step in the URL, the `?location=` preset and the session.
 *
 * - A preset and no session: the Capture step starts a session at that location; the Location
 *   step just shows the preset as its default.
 * - A preset and a session: the session's choice (Continue scanning, or Start new) shows instead
 *   of the step; nothing is replaced until it is answered.
 * - Coming in at the Location step (Home's shortcut, the nav, an old link) with a session: the
 *   same choice, unless the way in says `?resume` (Home's Resume shelf scan).
 * - A step in the URL (a reload, Back from a page): the session resumes at its own step; without
 *   one only the Location step exists.
 */
import type { ShelfStep } from '$lib/services/shelfSessionStore';

export interface EntryFacts {
	/** The step the URL names. */
	routeStep: ShelfStep;
	preset: string | null;
	/** The way in asked to resume. */
	resume?: boolean;
	session: { step: ShelfStep } | null;
}

export type EntryDecision =
	| { kind: 'stay' }
	| { kind: 'start'; location: string }
	| { kind: 'choice' }
	| { kind: 'redirect'; step: ShelfStep };

export function decideEntry({ routeStep, preset, resume, session }: EntryFacts): EntryDecision {
	if (preset) {
		if (session) return { kind: 'choice' };
		return routeStep === 'location' ? { kind: 'stay' } : { kind: 'start', location: preset };
	}
	if (session) {
		if (routeStep === 'location' && !resume) return { kind: 'choice' };
		return session.step === routeStep ? { kind: 'stay' } : { kind: 'redirect', step: session.step };
	}
	return routeStep === 'location' ? { kind: 'stay' } : { kind: 'redirect', step: 'location' };
}

/** The step a pathname under /shelf names, or null. */
export function stepOfPath(pathname: string): ShelfStep | null {
	const match = /\/shelf\/(location|capture|review)\/?$/.exec(pathname);
	return match ? (match[1] as ShelfStep) : null;
}

export function shelfPath(step: ShelfStep): string {
	return `/shelf/${step}`;
}

/** Back steps back; from the first step it leaves the flow. */
export function previousStep(step: ShelfStep): ShelfStep | null {
	return step === 'review' ? 'capture' : step === 'capture' ? 'location' : null;
}
