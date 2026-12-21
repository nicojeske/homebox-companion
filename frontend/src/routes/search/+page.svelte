<script lang="ts">
	/**
	 * Search (spec #41, Search screen): the query and filters live in the URL, which this route
	 * hands to the search state on every change. It only composes the parts; the state lives in
	 * `$lib/search/searchState.svelte` and each part in `$lib/components/search/`:
	 * the field with the typed-code row, the filter chips (#100), Did you mean, Places (#100), the
	 * results, and Maybe you meant (#103). Touch devices pull to refresh the index; mouse devices
	 * have the refresh icon on the results' header. The desktop list and detail (#101) wraps this.
	 */
	import { onMount, untrack } from 'svelte';
	import { page } from '$app/state';
	import PullToRefresh from '$lib/components/PullToRefresh.svelte';
	import DidYouMean from '$lib/components/search/DidYouMean.svelte';
	import FilterChips from '$lib/components/search/FilterChips.svelte';
	import MaybeMeant from '$lib/components/search/MaybeMeant.svelte';
	import Places from '$lib/components/search/Places.svelte';
	import SearchQueryField from '$lib/components/search/SearchQueryField.svelte';
	import SearchResults from '$lib/components/search/SearchResults.svelte';
	import { getInitPromise } from '$lib/services/tokenRefresh';
	import { device } from '$lib/stores/device.svelte';
	import { searchState } from '$lib/search/searchState.svelte';
	import { routeGuards } from '$lib/utils/routeGuard';

	let ready = $state(false);

	onMount(() => {
		let gone = false;
		void getInitPromise().then(() => {
			if (!gone && routeGuards.search()) ready = true;
		});
		return () => {
			gone = true;
			searchState.close();
		};
	});

	// Every URL Search lands on (open, typing, Back, a link) runs its search.
	$effect(() => {
		const url = page.url;
		// Opening reads and writes Search's state: only the URL is this effect's input.
		if (ready) untrack(() => searchState.open(url));
	});
</script>

<svelte:head>
	<title>Search - Homebox Companion</title>
</svelte:head>

<h1 class="sr-only">Search</h1>

<PullToRefresh onRefresh={() => searchState.refresh()} enabled={device.isTouch}>
	<div class="flex flex-col gap-lg pb-section">
		<SearchQueryField />
		<FilterChips />
		<DidYouMean />
		<Places />
		<SearchResults />
		<MaybeMeant />
	</div>
</PullToRefresh>
