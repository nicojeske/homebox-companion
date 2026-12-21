/**
 * The app's scan router: `ScanRouter` wired to Homebox, the browser and the BLE
 * scanner. The root layout calls `listenToBleScanner()`, which makes the router the
 * scanner's only subscriber; the camera and typed codes call `scanRouter.submit`.
 */

import { goto } from '$app/navigation';
import { resolve } from '$app/paths';
import { bleScanner } from '$lib/services/bleScanner.svelte';
import { resolveScannedCode } from '$lib/services/scanResolver';
import { showToast } from '$lib/stores/ui.svelte';
import { browseWorkflow } from '$lib/workflows/browse.svelte';
import { resolveNavHref } from '$lib/navigation/config';
import { searchQuery } from '$lib/navigation/shortcuts';
import { scanFeedback } from './feedback.svelte';
import { lookupScan } from './lookup';
import { ScanRouter } from './router.svelte';
import type { ScanDecision } from './rule';

/** Carry a scan decision out. The stand-ins (spec #39) are Browse filtered or searched. */
export async function openDecision(decision: ScanDecision): Promise<void> {
	switch (decision.open) {
		case 'item':
			await goto(resolve('/items/[id]', { id: decision.itemId }));
			return;
		case 'location':
			await browseWorkflow.showLocation({ id: decision.locationId, name: decision.name });
			await goto(resolve('/browse'));
			return;
		case 'tag':
			// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolveNavHref wraps resolve()
			await goto(resolveNavHref(`/tag/${encodeURIComponent(decision.assetId)}`));
			return;
		case 'barcode':
			await goto(resolve('/barcode/[code]', { code: decision.code }));
			return;
		case 'search':
			browseWorkflow.reset();
			browseWorkflow.setQuery(decision.query);
			await browseWorkflow.search();
			// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolved, plus the query
			await goto(resolve('/browse') + searchQuery(decision.query));
			return;
	}
}

export const scanRouter = new ScanRouter({
	resolve: resolveScannedCode,
	lookup: lookupScan,
	open: openDecision,
	feedback: (ok) => scanFeedback.signal(ok),
	toast: (message, type) => void showToast(message, type),
});

/** Route every BLE scan through the router. Returns the unsubscribe. */
export function listenToBleScanner(): () => void {
	return bleScanner.onScan((raw) => void scanRouter.submit(raw));
}
