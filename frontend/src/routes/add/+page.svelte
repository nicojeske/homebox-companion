<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import QuickAddView from '$lib/components/quick-add/QuickAddView.svelte';
	import { resolveNavHref } from '$lib/navigation/config';
	import { getInitPromise } from '$lib/services/tokenRefresh';
	import { locationNavigator } from '$lib/services/locationNavigator.svelte';
	import { locationStore } from '$lib/stores/locations.svelte';
	import { useFullWidth } from '$lib/stores/shell.svelte';
	import { applyRouteGuard } from '$lib/utils/routeGuard';
	import { quickAdd } from '$lib/workflows/quickAdd.svelte';

	/**
	 * Quick-add (spec #42): one screen to add one new thing, on touch and mouse devices alike.
	 * Query parameters are read once and dropped from the URL, so a reload does not apply them
	 * again; `?location=<id>` presets the Location (chip From location page).
	 */
	$effect(() => useFullWidth());

	let ready = $state(false);

	onMount(() => {
		let gone = false;
		const preset = page.url.searchParams.get('location');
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
			// Coming back after a save starts a new add (the location stays), not the old card.
			if (quickAdd.phase === 'saved') quickAdd.addAnother();
			quickAdd.open({ location: preset });
			ready = true;
		})();
		return () => (gone = true);
	});
</script>

<div class="pb-section pt-sm font-interface text-ink">
	{#if ready}
		<QuickAddView add={quickAdd} />
	{/if}
</div>
