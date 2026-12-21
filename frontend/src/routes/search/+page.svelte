<script lang="ts">
	/**
	 * Search (spec #41, Search screen): the query and filters live in the URL, which this route
	 * hands to the search state on every change. It only composes the parts; the state lives in
	 * `$lib/search/searchState.svelte` and each part in `$lib/components/search/`:
	 * the field, the filter chips (#100), the typed-code row ("Open 001-281 · …", first under the
	 * filters), Did you mean, Places (#100), the results, and Maybe you meant (#103). Touch devices pull to refresh the index; mouse devices
	 * have the refresh icon on the results' header.
	 *
	 * From 1024px the list and detail (`ListDetail`, #101) wraps them: a result opens in the
	 * detail pane, the item page in one column (`ItemView`). Lent out and Gone are this route with
	 * `?state=lent|gone`, so they get the same panes.
	 */
	import { onMount, untrack } from 'svelte';
	import type { Snapshot } from '@sveltejs/kit';
	import { page } from '$app/state';
	import OpenCodeRow from '$lib/components/OpenCodeRow.svelte';
	import PullToRefresh from '$lib/components/PullToRefresh.svelte';
	import ItemView from '$lib/components/item-page/ItemView.svelte';
	import ListDetail from '$lib/components/panes/ListDetail.svelte';
	import DidYouMean from '$lib/components/search/DidYouMean.svelte';
	import FilterChips from '$lib/components/search/FilterChips.svelte';
	import MaybeMeant from '$lib/components/search/MaybeMeant.svelte';
	import Places from '$lib/components/search/Places.svelte';
	import SearchQueryField from '$lib/components/search/SearchQueryField.svelte';
	import SearchResults from '$lib/components/search/SearchResults.svelte';
	import { resolveNavHref } from '$lib/navigation/config';
	import { getInitPromise } from '$lib/services/tokenRefresh';
	import { device } from '$lib/stores/device.svelte';
	import { searchKey } from '$lib/search/params';
	import { searchState } from '$lib/search/searchState.svelte';
	import { routeGuards } from '$lib/utils/routeGuard';

	let ready = $state(false);
	let openId = $state<string | null>(null);
	let listScroll = $state(0);

	// Back from the item page (Open item page) comes back to the same open row.
	export const snapshot: Snapshot<{ openId: string | null; listScroll: number }> = {
		capture: () => ({ openId, listScroll }),
		restore: (value) => ({ openId, listScroll } = value),
	};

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

	/** The rows Up / Down walk: the results, then Maybe you meant. */
	const ids = $derived([
		...searchState.hits.map((h) => h.id),
		...(searchState.settled ? searchState.maybeMeant.map((h) => h.id) : []),
	]);
</script>

<svelte:head>
	<title>Search - Homebox Companion</title>
</svelte:head>

<h1 class="sr-only">Search</h1>

<ListDetail
	{ids}
	bind:openId
	bind:listScroll
	key={searchKey(searchState.params)}
	hrefFor={(id) => resolveNavHref(`/items/${id}`)}
	onclear={() => searchState.clear()}
>
	{#snippet list({ onopen, openId })}
		<PullToRefresh onRefresh={() => searchState.refresh()} enabled={device.isTouch}>
			<div class="flex flex-col gap-lg pb-section">
				<SearchQueryField />
				<FilterChips />
				<OpenCodeRow query={searchState.text} />
				<DidYouMean />
				<Places />
				<SearchResults {onopen} {openId} />
				<MaybeMeant {onopen} {openId} />
			</div>
		</PullToRefresh>
	{/snippet}
	{#snippet detail(id)}
		<ItemView
			itemId={id}
			layout="pane"
			onchanged={() => searchState.revalidate()}
			ondeleted={() => {
				openId = null;
				searchState.revalidate();
			}}
		/>
	{/snippet}
</ListDetail>
