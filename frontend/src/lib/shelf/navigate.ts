/**
 * Moving between the shelf scan's steps (spec #46): the session's step is saved at once, then the
 * URL follows. Steps call these; the layout keeps the two in step when the browser's Back moves
 * the URL.
 */
import { goto } from '$app/navigation';
import { resolveNavHref } from '$lib/navigation/config';
import type { ShelfStep } from '$lib/services/shelfSessionStore';
import { shelfSession } from '$lib/workflows/shelfSession.svelte';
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
	await goToStep('capture');
}
