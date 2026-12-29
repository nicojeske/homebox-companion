/**
 * The app's scan router: `ScanRouter` wired to Homebox, the browser and the BLE
 * scanner. The root layout calls `listenToBleScanner()`, which makes the router the
 * scanner's only subscriber; the camera calls `scanRouter.submit`. Screens holding a task
 * register with `scanRouter.registerTask`; the root layout draws the task strip and frame.
 */

import { goto } from '$app/navigation';
import { resolve } from '$app/paths';
import { bleScanner } from '$lib/services/bleScanner.svelte';
import { resolveScannedCode } from '$lib/services/scanResolver';
import { showToast } from '$lib/stores/ui.svelte';
import { resolveNavHref } from '$lib/navigation/config';
import { searchHref } from '$lib/search/params';
import { moveVisit } from '$lib/workflows/moveVisit.svelte';
import { cameraResult } from './camera/cameraResult.svelte';
import { scanFeedback } from './feedback.svelte';
import { lookupScan } from './lookup';
import { ScanRouter } from './router.svelte';
import type { ScanDecision } from './rule';

/** A toast with a button (Open on the foreign-code warning) stays long enough to reach it. */
const ACTION_TOAST_MS = 8000;

/**
 * How long a looked-up code waits for a later one before it navigates (outside a task).
 * A BLE scanner sends a burst 20-150 ms apart, quicker than a person can re-aim and pull the
 * trigger again (well over 300 ms), and a lookup against a nearby Homebox often finishes in
 * between, so without a window every code of a burst would navigate. 250 ms covers a burst
 * with room to spare while a single scan still opens in under a quarter second, inside the
 * ~400 ms that feels instant. The window ends early when the next code arrives.
 */
export const SCAN_SETTLE_MS = 250;

/** Carry a scan decision out. A location opens its page; an unknown code opens Search with the raw text. */
export async function openDecision(decision: ScanDecision): Promise<void> {
	switch (decision.open) {
		case 'item':
			await goto(resolve('/items/[id]', { id: decision.itemId }));
			return;
		case 'location':
			// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolveNavHref wraps resolve()
			await goto(resolveNavHref(`/locations/${encodeURIComponent(decision.locationId)}`));
			return;
		case 'tag':
			// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolveNavHref wraps resolve()
			await goto(resolveNavHref(`/tag/${encodeURIComponent(decision.assetId)}`));
			return;
		case 'barcode':
			await goto(resolve('/barcode/[code]', { code: decision.code }));
			return;
		case 'search':
			// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolveNavHref wraps resolve()
			await goto(resolveNavHref(searchHref({ q: decision.query })));
			return;
	}
}

export const scanRouter = new ScanRouter({
	resolve: resolveScannedCode,
	lookup: lookupScan,
	open: (decision, pastTask) => {
		// The Move visit goes on across this Search, and Search shows the way back (#213 G5).
		if (pastTask && decision.open === 'search') moveVisit.openingSearch();
		return openDecision(decision);
	},
	feedback: (ok) => scanFeedback.signal(ok),
	card: cameraResult,
	settleMs: SCAN_SETTLE_MS,
	toast: (message, type, action, group) =>
		void (action
			? showToast(message, type, ACTION_TOAST_MS, { action, group })
			: showToast(message, type, undefined, { group })),
});

/** Route every BLE scan through the router. Returns the unsubscribe. */
export function listenToBleScanner(): () => void {
	return bleScanner.onScan((raw) => void scanRouter.submit(raw));
}
