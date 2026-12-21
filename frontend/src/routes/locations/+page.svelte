<script lang="ts">
	/**
	 * Locations (spec #43): every Room as an index card holding its outline, so any place is two
	 * clicks away. The facts come from the Search index (`GET /api/locations/overview`); a filter
	 * over names narrows the cards as you type. Three masonry columns from 1024px, one below, across the whole content pane.
	 */
	import { onMount } from 'svelte';
	import { MapPin, Search, X } from 'lucide-svelte';
	import { locations as locationsApi, type LocationOverview } from '$lib/api/locations';
	import EmptyDrawer from '$lib/components/EmptyDrawer.svelte';
	import IndexingNote from '$lib/components/IndexingNote.svelte';
	import NewPlace from '$lib/components/locations/NewPlace.svelte';
	import RoomCard from '$lib/components/locations/RoomCard.svelte';
	import { FOCUS_RING } from '$lib/components/partStyles';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import { buildRooms, filterRooms } from '$lib/locations/overview';
	import { useFullWidth } from '$lib/stores/shell.svelte';
	import { getInitPromise } from '$lib/services/tokenRefresh';
	import { routeGuards } from '$lib/utils/routeGuard';

	let overview = $state<LocationOverview | null>(null);
	let failed = $state(false);
	let text = $state('');
	let input = $state<HTMLInputElement | null>(null);

	const rooms = $derived(overview ? buildRooms(overview.locations) : []);
	const views = $derived(filterRooms(rooms, text));

	// The whole content pane of the wide shell, so three columns are wide enough for a Room's name.
	$effect(() => useFullWidth());

	let reload: () => Promise<void> = async () => {};

	onMount(() => {
		const controller = new AbortController();
		let timer: ReturnType<typeof setTimeout> | undefined;
		async function load(): Promise<void> {
			clearTimeout(timer);
			try {
				overview = await locationsApi.overview(controller.signal);
				failed = false;
				// While the index builds, look again so the cards fill in.
				if (overview.status.building) timer = setTimeout(() => void load(), 1500);
			} catch {
				if (!controller.signal.aborted && overview === null) failed = true;
			}
		}
		reload = load;
		void (async () => {
			await getInitPromise();
			if (!routeGuards.locations()) return;
			await load();
		})();
		return () => {
			controller.abort();
			clearTimeout(timer);
		};
	});
</script>

<svelte:head>
	<title>Locations - Homebox Companion</title>
</svelte:head>

<h1 class="sr-only">Locations</h1>

<div class="flex flex-col gap-lg pb-section">
	<div role="search" class="relative w-full lg:max-w-top-bar-field">
		<Search
			size={18}
			class="pointer-events-none absolute left-md top-1/2 -translate-y-1/2 text-ink-faded"
			aria-hidden="true"
		/>
		<input
			bind:this={input}
			bind:value={text}
			type="text"
			autocomplete="off"
			placeholder="Filter locations"
			aria-label="Filter locations"
			class="min-h-search-field w-full rounded-control border border-card-edge bg-oak-raised pl-field-icon pr-touch font-interface text-body text-ink placeholder:text-ink-faded focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-1 focus-visible:outline-brass-ink"
		/>
		{#if text}
			<button
				type="button"
				onclick={() => {
					text = '';
					input?.focus();
				}}
				class="absolute inset-y-0 right-0 flex min-w-touch items-center justify-center text-ink-faded hover:text-ink {FOCUS_RING}"
				aria-label="Clear filter"
			>
				<X size={18} />
			</button>
		{/if}
	</div>

	{#if overview === null && !failed}
		<div class="flex flex-col gap-lg" role="status" aria-label="Loading locations">
			<Skeleton width="100%" height="140px" />
			<Skeleton width="100%" height="140px" />
		</div>
	{:else if failed}
		<EmptyDrawer icon={MapPin}>
			<p class="text-body text-ink">Could not load locations.</p>
		</EmptyDrawer>
	{:else if rooms.length === 0}
		<EmptyDrawer icon={MapPin}>
			{#if overview?.status.building}
				<IndexingNote status={overview.status} class="text-body text-ink" />
			{:else}
				<p class="text-body text-ink">No locations yet.</p>
			{/if}
		</EmptyDrawer>
		{#if !overview?.status.building}
			<NewPlace label="+ New location" parentId={null} oncreated={reload} />
		{/if}
	{:else if views.length === 0}
		<EmptyDrawer icon={MapPin}>
			<p class="text-body text-ink">No location called that.</p>
		</EmptyDrawer>
	{:else}
		<div class="columns-1 gap-lg lg:columns-3">
			{#each views as view (view.room.id)}
				<div class="mb-lg break-inside-avoid">
					<RoomCard {view} oncreated={reload} />
				</div>
			{/each}
			{#if !text}
				<div class="mb-lg break-inside-avoid">
					<NewPlace label="+ New location" parentId={null} oncreated={reload} />
				</div>
			{/if}
		</div>
	{/if}
</div>
