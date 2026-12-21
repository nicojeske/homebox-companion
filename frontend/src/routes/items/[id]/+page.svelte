<script lang="ts">
	import { onMount } from 'svelte';
	import { afterNavigate, goto } from '$app/navigation';
	import { page } from '$app/state';
	import BackLink from '$lib/components/BackLink.svelte';
	import ItemView from '$lib/components/item-page/ItemView.svelte';
	import { useFullWidth } from '$lib/stores/shell.svelte';
	import { routeGuards } from '$lib/utils/routeGuard';
	import { getInitPromise } from '$lib/services/tokenRefresh';
	import { resolveNavHref } from '$lib/navigation/config';
	import { afterDelete } from '$lib/navigation/returnTo';
	import { searchState } from '$lib/search/searchState.svelte';

	/**
	 * The item page, "Fix-it" (spec #40): Back to Search over the item's content
	 * (`ItemView`, shared with Search's desktop detail pane). Phone: one column. Wide (from
	 * 1024px, DESIGN.md Cabinet panes): the card column left, the ruled form right.
	 */
	const itemId = $derived(page.params.id);

	// Where the item page was opened from: a delete goes back there (Home when opened directly).
	let cameFrom: string | null = null;
	// Opened from Search: Back to Search steps back in history, so its query and scroll return.
	let fromSearch = $state(false);
	afterNavigate(({ from, to }) => {
		if (from?.url && from.url.pathname !== to?.url.pathname) {
			cameFrom = from.url.pathname + from.url.search;
			fromSearch = from.url.pathname === resolveNavHref('/search');
		}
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
		href={searchState.href}
		label="Back to Search"
		onclick={fromSearch ? () => history.back() : undefined}
	/>

	{#if ready && itemId}
		{@const id = itemId}
		<ItemView itemId={id} ondeleted={() => deleted(id)} />
	{/if}
</div>
