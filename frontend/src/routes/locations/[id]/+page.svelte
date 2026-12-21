<script lang="ts">
	/**
	 * A location's page (spec #43, variant C "Visual tiles"): the hero card, the sub-location tiles
	 * and the grid of the items directly here. Thin on purpose: the data comes from
	 * `LocationPageState`, the parts live in `lib/components/location-page/`.
	 */
	import { onMount, untrack } from 'svelte';
	import { MapPin, Settings } from 'lucide-svelte';
	import { page } from '$app/state';
	import EmptyDrawer from '$lib/components/EmptyDrawer.svelte';
	import IndexingNote from '$lib/components/IndexingNote.svelte';
	import ItemGrid from '$lib/components/location-page/ItemGrid.svelte';
	import NewPlace from '$lib/components/locations/NewPlace.svelte';
	import LocationHero from '$lib/components/location-page/LocationHero.svelte';
	import LocationSettingsSheet from '$lib/components/location-page/LocationSettingsSheet.svelte';
	import LocationMissing from '$lib/components/location-page/LocationMissing.svelte';
	import SubLocationTiles from '$lib/components/location-page/SubLocationTiles.svelte';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import { LocationPageState } from '$lib/locations/locationPage.svelte';
	import { FOCUS_RING, TOUCH_HIT_AREA } from '$lib/components/partStyles';
	import { recordRecentPlace } from '$lib/locations/recentPlaces';
	import { getInitPromise } from '$lib/services/tokenRefresh';
	import { routeGuards } from '$lib/utils/routeGuard';

	const loader = new LocationPageState();
	const locationId = $derived(page.params.id);
	let ready = $state(false);
	let settingsOpen = $state(false);

	onMount(() => {
		void getInitPromise().then(() => {
			if (routeGuards.locations()) ready = true;
		});
		return () => loader.stop();
	});

	$effect(() => {
		const id = locationId;
		if (ready && id) untrack(() => void loader.load(id));
	});

	const data = $derived(loader.data);

	// Recent places (Home): a page that loaded counts as opened.
	$effect(() => {
		const id = data?.location.id;
		if (id) recordRecentPlace(id);
	});
</script>

<svelte:head>
	<title>{data ? `${data.location.name} - ` : ''}Locations - Homebox Companion</title>
</svelte:head>

<div class="flex flex-col gap-lg pb-section pt-sm font-interface text-ink">
	{#if loader.status === 'missing'}
		<LocationMissing />
	{:else if data}
		{#if data.status.building}
			<IndexingNote status={data.status} class="text-label text-ink-faded" />
		{/if}
		<LocationHero location={data.location} counts={data.counts}>
			{#snippet gear()}
				<button
					type="button"
					class="relative shrink-0 rounded-tag p-xs text-ink-faded hover:text-ink {FOCUS_RING} {TOUCH_HIT_AREA}"
					aria-label="Location settings"
					onclick={() => (settingsOpen = true)}
				>
					<Settings size={18} aria-hidden="true" />
				</button>
			{/snippet}
		</LocationHero>
		<LocationSettingsSheet
			bind:open={settingsOpen}
			location={data.location}
			onchanged={() => loader.reload()}
		/>
		<SubLocationTiles tiles={data.subLocations}>
			{#snippet extra()}
				<NewPlace
					label="+ New"
					parentId={data.location.id}
					oncreated={() => loader.reload()}
					class="h-full"
				/>
			{/snippet}
		</SubLocationTiles>
		<ItemGrid items={data.items} />
	{:else if loader.status === 'failed'}
		<EmptyDrawer icon={MapPin}>
			<p class="text-body text-ink">Could not load this location.</p>
		</EmptyDrawer>
	{:else}
		<div class="flex flex-col gap-lg" role="status" aria-label="Loading location">
			<Skeleton width="100%" height="160px" />
			<Skeleton width="100%" height="120px" />
		</div>
	{/if}
</div>
