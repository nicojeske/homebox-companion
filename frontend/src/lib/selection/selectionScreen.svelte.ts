/**
 * The select-mode wiring every screen with a `Selection` shares (Search, the location page), called
 * once while the screen's component initialises:
 *
 * - the phone's bar takes the tabs' place while select mode is on;
 * - on the phone select mode owns one same-page history entry, so the browser's Back leaves it
 *   (like the camera scan). A new query replaces that entry's URL and drops its state, which is
 *   not Back: only a real `popstate` leaves, so ticks survive query and filter changes;
 * - × gives the entry back, unless the URL moved on since (going back would restore the old query);
 * - leaving the screen clears the selection (no basket across screens).
 */
import { onMount, untrack } from 'svelte';
import { pushState } from '$app/navigation';
import { page } from '$app/state';
import { device } from '$lib/stores/device.svelte';
import type { BulkActionHandler } from './actions';
import { selectionBar } from './phoneBar.svelte';
import type { Selection } from './selection.svelte';
import { printerSettings } from '$lib/workflows/printerSettings.svelte';

export function useSelectionScreen<T extends { id: string }>(
	selection: Selection<T>,
	onaction: BulkActionHandler,
	/** Cleanup lists: the Dismiss · reason label (read when the bar draws). */
	dismissLabel?: () => string | undefined
): void {
	$effect(() =>
		selectionBar.use(() =>
			!device.isWide && selection.active
				? {
						count: selection.count,
						onaction,
						onleave: () => selection.leave(),
						dismissLabel: dismissLabel?.(),
					}
				: null
		)
	);

	// Bulk Print tags must start in its click, so the printer settings load when select mode opens.
	$effect(() => {
		if (!selection.active) return;
		untrack(() => {
			if (printerSettings.printingAvailable) void printerSettings.ensureLoaded();
		});
	});

	let entryHref: string | null = null;
	$effect(() => {
		const on = !device.isWide && selection.active;
		untrack(() => {
			if (on && entryHref === null) {
				pushState('', { ...page.state, selecting: true });
				entryHref = page.url.href;
			} else if (!on && entryHref !== null) {
				const unmoved = entryHref === page.url.href;
				entryHref = null;
				if (unmoved) history.back();
			}
		});
	});

	onMount(() => {
		const onpop = () => {
			if (entryHref === null) return;
			entryHref = null;
			selection.leave();
		};
		window.addEventListener('popstate', onpop);
		return () => {
			window.removeEventListener('popstate', onpop);
			selection.leave();
		};
	});
}
