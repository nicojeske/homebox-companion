<script lang="ts">
	/**
	 * A location's page (spec #43, variant C "Visual tiles"): the hero card, the sub-location tiles
	 * and the grid of the items directly here. Thin on purpose: the data comes from
	 * `LocationPageState`, the parts live in `lib/components/location-page/`.
	 */
	import { onMount, untrack } from 'svelte';
	import { goto, pushState } from '$app/navigation';
	import type { Snapshot } from '@sveltejs/kit';
	import { MapPin, Settings, X } from 'lucide-svelte';
	import { page } from '$app/state';
	import Chip from '$lib/components/Chip.svelte';
	import EmptyDrawer from '$lib/components/EmptyDrawer.svelte';
	import ItemView from '$lib/components/item-page/ItemView.svelte';
	import ListDetail from '$lib/components/panes/ListDetail.svelte';
	import IndexingNote from '$lib/components/IndexingNote.svelte';
	import CatchAllSwitch from '$lib/components/location-page/CatchAllSwitch.svelte';
	import ItemGrid from '$lib/components/location-page/ItemGrid.svelte';
	import NewPlace from '$lib/components/locations/NewPlace.svelte';
	import LocationHero from '$lib/components/location-page/LocationHero.svelte';
	import LocationDeleteSection from '$lib/components/location-page/LocationDeleteSection.svelte';
	import LocationSettingsSheet from '$lib/components/location-page/LocationSettingsSheet.svelte';
	import LocationMissing from '$lib/components/location-page/LocationMissing.svelte';
	import SubLocationTiles from '$lib/components/location-page/SubLocationTiles.svelte';
	import DeskSelectionBar from '$lib/components/selection/DeskSelectionBar.svelte';
	import BulkActionSheets from '$lib/components/selection/BulkActionSheets.svelte';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import ItemGridSwitch from '$lib/components/location-page/ItemGridSwitch.svelte';
	import { LocationPageState } from '$lib/locations/locationPage.svelte';
	import { loadIncludeSub, saveIncludeSub } from '$lib/locations/pagePrefs';
	import { resolveNavHref } from '$lib/navigation/config';
	import { FOCUS_RING, TOUCH_HIT_AREA } from '$lib/components/partStyles';
	import type { LocationPageItem } from '$lib/api/locations';
	import { BulkActions } from '$lib/selection/bulkActions.svelte';
	import { selectionBar } from '$lib/selection/phoneBar.svelte';
	import { Selection } from '$lib/selection/selection.svelte';
	import type { BulkTarget } from '$lib/services/bulkActions';
	import { device } from '$lib/stores/device.svelte';
	import { recordRecentPlace } from '$lib/locations/recentPlaces';
	import { getInitPromise } from '$lib/services/tokenRefresh';
	import { routeGuards } from '$lib/utils/routeGuard';

	const loader = new LocationPageState();
	const locationId = $derived(page.params.id);
	let ready = $state(false);
	/** Remembered on this device for every location page; Show gone is not. */
	let includeSub = $state(loadIncludeSub());
	/** The location Show gone is on for: it ends when another location opens. */
	let goneFor = $state<string | null>(null);
	const showGone = $derived(goneFor !== null && goneFor === locationId);
	function setShowGone(on: boolean): void {
		goneFor = on ? (locationId ?? null) : null;
	}

	function setIncludeSub(on: boolean): void {
		includeSub = on;
		saveIncludeSub(on);
	}
	let settingsOpen = $state(false);

	onMount(() => {
		void getInitPromise().then(() => {
			if (routeGuards.locations()) ready = true;
		});
		return () => {
			loader.stop();
			selection.leave();
		};
	});

	// ---- Selection (spec #44): the grid's ticks, the bars and the bulk actions ----
	const selection = new Selection<LocationPageItem>();

	/** An item as the bulk runner's target: what the confirm sheet can say before anything is written. */
	function targetOf(item: LocationPageItem): BulkTarget {
		return {
			id: item.id,
			name: item.name,
			photoId: item.imageId,
			state: item.state,
			parentId: item.locationId,
			tags: item.tags,
			assetId: item.assetId,
		};
	}

	/** A run that ended reloads the grid at once; failed and not done items stay selected. */
	const bulk = new BulkActions(selection, targetOf, {
		onsettled: () => void loader.reload(),
		order: () => loader.data?.items.map((i) => i.id) ?? [],
	});

	// The phone's bar takes the tabs' place while select mode is on.
	$effect(() =>
		selectionBar.use(() =>
			!device.isWide && selection.active
				? { count: selection.count, onaction: bulk.handle, onleave: () => selection.leave() }
				: null
		)
	);

	// Back leaves select mode on the phone: it owns a same-page history entry (like Search).
	let ownsEntry = false;
	$effect(() => {
		const on = !device.isWide && selection.active;
		untrack(() => {
			if (on && !ownsEntry) {
				pushState('', { ...page.state, selecting: true });
				ownsEntry = true;
			} else if (!on && ownsEntry) {
				ownsEntry = false;
				history.back();
			}
		});
	});
	$effect(() => {
		if (!page.state.selecting && ownsEntry) {
			ownsEntry = false;
			selection.leave();
		}
	});

	$effect(() => {
		const id = locationId;
		const options = { includeSub, showGone };
		if (ready && id) untrack(() => void loader.load(id, options));
	});

	/** The item open in the detail pane (wide screens). */
	let openId = $state<string | null>(null);
	let listScroll = $state(0);

	// Back from the item page comes back to the same open item.
	export const snapshot: Snapshot<{ openId: string | null; listScroll: number }> = {
		capture: () => ({ openId, listScroll }),
		restore: (value) => ({ openId, listScroll } = value),
	};

	// Another location starts with no item open.
	let shownId: string | undefined;
	$effect(() => {
		if (shownId !== undefined && shownId !== locationId) {
			openId = null;
			selection.leave();
		}
		shownId = locationId;
	});

	/** The items count: everything inside. The gone count: that too, with the gone ones. */
	function showGoneToo(): void {
		setIncludeSub(true);
		setShowGone(true);
	}

	const data = $derived(loader.data);

	// Recent places (Home): a page that loaded counts as opened.
	$effect(() => {
		const id = data?.location.id;
		if (id) recordRecentPlace(id);
	});

	const emptyText = $derived.by(() => {
		if (!data) return undefined;
		const { counts, subLocations } = data;
		if (counts.items + counts.gone === 0 && subLocations.length === 0)
			return 'Empty. Delete it from the settings (gear)';
		if (!includeSub && counts.items > 0) return 'Nothing directly here. Tick Include sub-locations';
		return 'Nothing here.';
	});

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

{#snippet content(onopen?: (id: string) => void, openIdNow: string | null = null)}
	<div class="flex flex-col gap-lg pb-section pt-sm font-interface text-ink">
		{#if data}
			{#if data.status.building}
				<IndexingNote status={data.status} class="text-label text-ink-faded" />
			{/if}
			<LocationHero
				location={data.location}
				counts={data.counts}
				onshowitems={() => setIncludeSub(true)}
				onshowgone={showGoneToo}
			>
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
				{#snippet actions()}
					{#if device.isTouch}
						<!-- eslint-disable svelte/no-navigation-without-resolve -- resolved via resolveNavHref() -->
						<a
							href={resolveNavHref(`/move?to=${data.location.id}`)}
							class="inline-flex min-h-button-primary items-center justify-center rounded-control border border-brass-ink px-lg text-button-label text-brass-ink hover:bg-brass-wash {FOCUS_RING}"
							>Move here</a
						>
						<!-- eslint-enable svelte/no-navigation-without-resolve -->
					{/if}
				{/snippet}
			</LocationHero>
			<LocationSettingsSheet
				bind:open={settingsOpen}
				location={data.location}
				onchanged={() => loader.reload()}
			>
				{#snippet catchall()}
					<CatchAllSwitch
						locationId={data.location.id}
						catchAll={data.location.catchAll}
						onchanged={() => loader.reload()}
					/>
				{/snippet}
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
			<SubLocationTiles tiles={data.subLocations} compact={openIdNow !== null}>
				{#snippet extra()}
					<NewPlace
						label="+ New"
						parentId={data.location.id}
						oncreated={() => loader.reload()}
						class="h-full"
					/>
				{/snippet}
			</SubLocationTiles>
			{#if device.isWide && selection.count > 0}
				<DeskSelectionBar
					count={selection.count}
					onaction={bulk.handle}
					onclear={() => selection.clear()}
				/>
			{/if}
			<ItemGrid
				items={data.items}
				{selection}
				{emptyText}
				{onopen}
				openId={openIdNow}
				compact={openIdNow !== null}
			>
				{#snippet header()}
					<ItemGridSwitch
						label="Include sub-locations"
						checked={includeSub}
						onchange={setIncludeSub}
					/>
					{#if showGone}
						<div class="flex">
							<Chip icon={X} onclick={() => setShowGone(false)}>Showing gone</Chip>
						</div>
					{/if}
				{/snippet}
			</ItemGrid>
		{/if}
	</div>
{/snippet}

{#if data}
	<ListDetail
		ids={data.items.map((item) => item.id)}
		bind:openId
		bind:listScroll
		key={`${locationId}:${includeSub}:${showGone}`}
		hrefFor={(id) => resolveNavHref(`/items/${id}`)}
		backLabel="Back to items"
		listPane="fill"
	>
		{#snippet list({ onopen, openId: openIdNow })}
			{@render content(onopen, openIdNow)}
		{/snippet}
		{#snippet detail(id)}
			<ItemView
				itemId={id}
				layout="pane"
				onchanged={() => void loader.reload()}
				ondeleted={() => {
					openId = null;
					void loader.reload();
				}}
			/>
		{/snippet}
	</ListDetail>
{:else}
	<div class="flex flex-col gap-lg pb-section pt-sm font-interface text-ink">
		{#if loader.status === 'missing'}
			<LocationMissing />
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
{/if}

<BulkActionSheets {bulk} {selection} />
