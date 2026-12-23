/**
 * Moving between the shelf scan's steps (spec #46): the session's step is saved at once, then the
 * URL follows. Steps call these; the layout keeps the two in step when the browser's Back moves
 * the URL.
 */
import { goto } from '$app/navigation';
import { resolveNavHref } from '$lib/navigation/config';
import { cameraScan } from '$lib/scan/camera/cameraScan.svelte';
import type { ShelfStep } from '$lib/services/shelfSessionStore';
import { shelfSession } from '$lib/workflows/shelfSession.svelte';
import { shelfSubmit } from '$lib/workflows/shelfSubmit.svelte';
import { shelfPath } from './entry';

export async function goToStep(step: ShelfStep, opts: { replace?: boolean } = {}): Promise<void> {
	await shelfSession.goTo(step);
	// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolveNavHref wraps resolve()
	await goto(resolveNavHref(shelfPath(step)), { replaceState: opts.replace ?? false });
}

/** A location was picked or scanned on the Location step: it is the shelf, and Capture is next. */
export async function pickShelfLocation(locationId: string): Promise<void> {
	if (shelfSession.exists) await shelfSession.setLocation(locationId);
	else await shelfSession.start(locationId, 'capture');
	// A camera that picked the location closes with the move and its history entry is replaced.
	await goToStep('capture', { replace: cameraScan.mode !== null });
}

/**
 * Start new (the choice above a step when a way in names a location and a session is open): the
 * old session and its photos go. With a preset and not on the Location step, the new session
 * starts at that location on Capture; otherwise the Location step is where it goes on.
 */
export async function startNewSession(
	preset: string | null,
	onLocationStep: boolean
): Promise<void> {
	await shelfSession.discard();
	if (preset && !onLocationStep) {
		await shelfSession.start(preset, 'capture');
		await goToStep('capture', { replace: true });
	}
}

/**
 * Submit all finished: Done opens with what was added, then the session is cleared (the summary
 * lives in `shelfSubmit.done`, so Done needs nothing from the session).
 */
export async function openDone(): Promise<void> {
	if (!shelfSubmit.finish()) return;
	// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolveNavHref wraps resolve()
	await goto(resolveNavHref('/shelf/done'), { replaceState: true });
	await shelfSession.discard();
}

/** Scan another shelf: the finished shelf is done with, and the Location step asks for the next. */
export async function scanAnotherShelf(): Promise<void> {
	shelfSubmit.clearDone();
	await goToStep('location', { replace: true });
}

/** More in this location: a new session at the same location, on Capture with an empty grid. */
export async function scanMoreHere(locationId: string): Promise<void> {
	shelfSubmit.clearDone();
	await shelfSession.start(locationId, 'capture');
	await goToStep('capture', { replace: true });
}
