<script lang="ts">
	/**
	 * A location's page (spec #43, variant C "Visual tiles"): the hero card, the sub-location tiles
	 * and the grid of the items directly here. Thin on purpose: the data comes from
	 * `LocationPageState`, the parts live in `lib/components/location-page/`.
	 */
	import { onMount, untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { MapPin, Settings } from 'lucide-svelte';
	import { page } from '$app/state';
	import EmptyDrawer from '$lib/components/EmptyDrawer.svelte';
	import IndexingNote from '$lib/components/IndexingNote.svelte';
	import ItemGrid from '$lib/components/location-page/ItemGrid.svelte';
	import LocationHero from '$lib/components/location-page/LocationHero.svelte';
	import LocationDeleteSection from '$lib/components/location-page/LocationDeleteSection.svelte';
	import LocationSettingsSheet from '$lib/components/location-page/LocationSettingsSheet.svelte';
	import LocationMissing from '$lib/components/location-page/LocationMissing.svelte';
	import SubLocationTiles from '$lib/components/location-page/SubLocationTiles.svelte';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import { LocationPageState } from '$lib/locations/locationPage.svelte';
	import { FOCUS_RING, TOUCH_HIT_AREA } from '$lib/components/partStyles';
	import { resolveNavHref } from '$lib/navigation/config';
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

	/** The location is deleted: land on its parent's page, or the Locations screen for a Room. */
	async function afterDelete(parentId: string | null): Promise<void> {
		settingsOpen = false;
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolved via resolveNavHref()
		await goto(resolveNavHref(parentId ? `/locations/${parentId}` : '/locations'));
	}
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
		>
			{#snippet danger()}
				<LocationDeleteSection
					location={data.location}
					counts={data.counts}
					subLocationCount={data.subLocations.length}
					onchanged={() => loader.reload()}
					ondeleted={(parentId) => void afterDelete(parentId)}
				/>
			{/snippet}
		</LocationSettingsSheet>
		<SubLocationTiles tiles={data.subLocations} />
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
