<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import QuickAddView from '$lib/components/quick-add/QuickAddView.svelte';
	import { resolveNavHref } from '$lib/navigation/config';
	import { getInitPromise } from '$lib/services/tokenRefresh';
	import { locationNavigator } from '$lib/services/locationNavigator.svelte';
	import { locationStore } from '$lib/stores/locations.svelte';
	import { device } from '$lib/stores/device.svelte';
	import { useFullWidth } from '$lib/stores/shell.svelte';
	import { applyRouteGuard } from '$lib/utils/routeGuard';
	import { quickAdd } from '$lib/workflows/quickAdd.svelte';

	/**
	 * Quick-add (spec #42): one screen to add one new thing, on touch and mouse devices alike.
	 * Query parameters are read once and dropped from the URL, so a reload does not apply them
	 * again; `?location=<id>` presets the Location (chip From location page), `?barcode=<gtin>` the
	 * Product barcode and its lookup (chip Lookup), `?tag=001-312` the Asset tag (chip Scan).
	 */
	$effect(() => useFullWidth());

	let ready = $state(false);

	onMount(() => {
		let gone = false;
		const preset = page.url.searchParams.get('location');
		const barcode = page.url.searchParams.get('barcode');
		const tag = page.url.searchParams.get('tag');
		let stopWatching = () => {};
		let stopScanning = () => {};
		void (async () => {
			await getInitPromise();
			if (gone || !applyRouteGuard({ auth: true })) return;
			if (page.url.search) {
				// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolveNavHref wraps resolve()
				void goto(resolveNavHref('/add'), { replaceState: true, keepFocus: true, noScroll: true });
			}
			// The default checks a location against the tree: it has to be loaded first.
			if (locationStore.flatList.length === 0) await locationNavigator.loadTree();
			if (gone) return;
			// Coming back after a save starts a new add (the location stays), not the old card;
			// photos that did not upload keep the card (and its Retry) until they go up or are let go.
			if (quickAdd.phase === 'saved' && quickAdd.photoSummary.failed === 0) quickAdd.addAnother();
			// The draft from an earlier visit comes back first; presets then meet it (and offer
			// "Add to current draft" / "Start new"). Watching starts after, so it never saves
			// the empty form over a draft that is still to be read.
			await quickAdd.restoreDraft();
			if (gone) return;
			quickAdd.open({ location: preset, barcode, tag });
			const stopDraft = quickAdd.watchDraft();
			const stopAi = quickAdd.watchAi();
			stopWatching = () => {
				stopDraft();
				stopAi();
			};
			// Scans fill this form on a touch device; a mouse device has no scan task. Registered
			// last and only while the page is up, so no task outlives it.
			if (device.isTouch) stopScanning = quickAdd.startScanning();
			ready = true;
		})();
		return () => {
			gone = true;
			void quickAdd.flushDraft();
			stopWatching();
			stopScanning();
		};
	});
</script>

<!-- An app switch or a killed tab: write the draft before the page goes to the background. -->
<svelte:document onvisibilitychange={() => document.hidden && void quickAdd.flushDraft()} />
<svelte:window onpagehide={() => void quickAdd.flushDraft()} />

<div class="pb-section pt-sm font-interface text-ink">
	{#if ready}
		<QuickAddView add={quickAdd} />
	{/if}
</div>
