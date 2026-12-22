<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { afterNavigate, goto, replaceState } from '$app/navigation';
	import { page } from '$app/state';
	import BackLink from '$lib/components/BackLink.svelte';
	import ItemView from '$lib/components/item-page/ItemView.svelte';
	import { useFullWidth } from '$lib/stores/shell.svelte';
	import { routeGuards } from '$lib/utils/routeGuard';
	import { getInitPromise } from '$lib/services/tokenRefresh';
	import { resolveNavHref } from '$lib/navigation/config';
	import { itemBackLink, originLocationId } from '$lib/navigation/itemBack';
	import { afterDelete } from '$lib/navigation/returnTo';
	import { searchState } from '$lib/search/searchState.svelte';
	import { locationNavigator } from '$lib/services/locationNavigator.svelte';
	import { locationStore } from '$lib/stores/locations.svelte';

	/**
	 * The item page, "Fix-it" (spec #40): a back link to where it was opened from over the item's content
	 * (`ItemView`, shared with Search's desktop detail pane). Phone: one column. Wide (from
	 * 1024px, DESIGN.md Cabinet panes): the card column left, the ruled form right.
	 */
	const itemId = $derived(page.params.id);

	// Where the item page was opened from (null when opened directly): the back link names it,
	// and a delete goes back there (Home when opened directly). Kept on the history entry, so
	// coming back to this page by Back or Forward does not take that for the origin.
	let cameFrom = $state<string | null>(null);
	afterNavigate(({ from, to, type }) => {
		if (type === 'popstate') {
			cameFrom = page.state.itemOrigin ?? null;
		} else if (from?.url && from.url.pathname !== to?.url.pathname) {
			cameFrom = from.url.pathname + from.url.search;
			replaceState('', { ...page.state, itemOrigin: cameFrom });
		}
	});

	const originLocation = $derived(originLocationId(cameFrom));
	const backLink = $derived(
		itemBackLink(cameFrom, {
			searchHref: searchState.href,
			locationName: locationStore.flatList.find((f) => f.location.id === originLocation)?.location
				.name,
		})
	);
	// The location's name comes from the tree, which may not be loaded yet.
	$effect(() => {
		if (originLocation && untrack(() => locationStore.flatList.length === 0))
			void locationNavigator.loadTree();
	});

	async function deleted(id: string): Promise<void> {
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolveNavHref wraps resolve()
		await goto(resolveNavHref(afterDelete(cameFrom, id)));
	}

	$effect(() => useFullWidth());

	// Scans reach this page through the app-wide scan router: outside an edit the scan rule
	// opens what was scanned; while the asset ID edit is open, `AssetIdInput` holds the scans.
	let ready = $state(false);
	onMount(() => {
		let gone = false;
		void getInitPromise().then(() => {
			if (!gone && routeGuards.itemDetail()) ready = true;
		});
		return () => (gone = true);
	});
</script>

<div class="flex flex-col gap-lg pb-section pt-sm font-interface text-ink">
	<BackLink
		href={backLink.href}
		label={backLink.label}
		onclick={backLink.back ? () => history.back() : undefined}
	/>

	{#if ready && itemId}
		{@const id = itemId}
		<ItemView itemId={id} ondeleted={() => deleted(id)} />
	{/if}
</div>
